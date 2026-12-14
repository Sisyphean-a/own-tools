import { baseParse, NodeTypes, type ElementNode, type RootNode, type TemplateChildNode } from '@vue/compiler-dom';
import { parse, type SFCBlock, type SFCDescriptor } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import type {
  ComponentImport,
  ComponentTagUsage,
  EmitEventLocations,
  EmitEventTarget,
  EmitListener,
  FunctionDeclarationTarget,
  ParentEmitListenerTarget,
  VueFileIndex,
} from '../types';
import { containsOffset, lineStartOffsets, normalizeComponentName } from '../utils/text';
import {
  createSourceFile,
  findEmitEventAt,
  findEmitEventLocations,
  findFunctionDeclarationAt,
} from './typescriptAnalyzer';

interface ScriptSegment {
  content: string;
  start: number;
}

export interface VueLookupOptions {
  emitsEnabled: boolean;
  functionsEnabled: boolean;
  componentsEnabled: boolean;
}

export interface VueLookupTarget {
  parentListener?: ParentEmitListenerTarget;
  emitEvent?: EmitEventTarget;
  function?: FunctionDeclarationTarget;
  componentEntry?: true;
}

function descriptorFor(source: string): SFCDescriptor | undefined {
  const { descriptor, errors } = parse(source, { sourceMap: false });
  return errors.length === 0 ? descriptor : undefined;
}

function contentStart(source: string, block: Pick<SFCBlock, 'content' | 'loc'>): number {
  return source.indexOf(block.content, block.loc.start.offset);
}

function blockContainsOffset(source: string, block: SFCBlock | null | undefined, offset: number): boolean {
  if (!block) {
    return false;
  }

  const start = contentStart(source, block);
  return start >= 0 && containsOffset({ start, end: start + block.content.length }, offset);
}

function scriptSegments(source: string, descriptor: SFCDescriptor): ScriptSegment[] {
  const segments: ScriptSegment[] = [];

  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) {
      continue;
    }

    const start = contentStart(source, block);
    if (start >= 0) {
      segments.push({ content: block.content, start });
    }
  }

  return segments;
}

function collectImports(segments: ScriptSegment[]): ComponentImport[] {
  const imports: ComponentImport[] = [];

  for (const segment of segments) {
    const sourceFile = createSourceFile(segment.content, 'component.ts');
    sourceFile.forEachChild((node) => {
      if (!ts.isImportDeclaration(node) || !node.importClause?.name || !ts.isStringLiteral(node.moduleSpecifier)) {
        return;
      }

      imports.push({
        localName: node.importClause.name.text,
        source: node.moduleSpecifier.text,
        range: {
          start: segment.start + node.importClause.name.getStart(sourceFile),
          end: segment.start + node.importClause.name.getEnd(),
        },
      });
    });
  }

  return imports;
}

function collectElementData(
  node: TemplateChildNode | RootNode,
  templateStart: number,
  componentTags: ComponentTagUsage[],
  emitListeners: EmitListener[],
): void {
  if (node.type === NodeTypes.ROOT) {
    node.children.forEach((child) => collectElementData(child, templateStart, componentTags, emitListeners));
    return;
  }

  if (node.type !== NodeTypes.ELEMENT) {
    return;
  }

  const element = node as ElementNode;
  const elementRange = {
    start: templateStart + element.loc.start.offset,
    end: templateStart + element.loc.end.offset,
  };
  const tagStart = elementRange.start + 1;
  componentTags.push({
    name: element.tag,
    range: { start: tagStart, end: tagStart + element.tag.length },
    elementRange,
  });

  for (const property of element.props) {
    if (property.type !== NodeTypes.DIRECTIVE || property.name !== 'on' || !property.arg
      || property.arg.type !== NodeTypes.SIMPLE_EXPRESSION || !property.arg.isStatic) {
      continue;
    }

    const eventName = property.arg.content;
    const eventOffset = property.loc.source.indexOf(eventName);
    if (eventOffset < 0) {
      continue;
    }

    const start = templateStart + property.loc.start.offset + eventOffset;
    emitListeners.push({
      eventName,
      range: { start, end: start + eventName.length },
      elementRange,
    });
  }

  element.children.forEach((child) => collectElementData(child, templateStart, componentTags, emitListeners));
}

function emptyVueFileIndex(source: string): VueFileIndex {
  return { lineStarts: lineStartOffsets(source), imports: [], componentTags: [], emitListeners: [] };
}

function indexVueFileWithDescriptor(source: string, descriptor: SFCDescriptor): VueFileIndex {
  const lineStarts = lineStartOffsets(source);
  const imports = collectImports(scriptSegments(source, descriptor));
  const componentTags: ComponentTagUsage[] = [];
  const emitListeners: EmitListener[] = [];

  if (!descriptor.template) {
    return { lineStarts, imports, componentTags, emitListeners };
  }

  const templateStart = contentStart(source, descriptor.template);
  if (templateStart < 0) {
    return { lineStarts, imports, componentTags, emitListeners };
  }

  try {
    const ast = baseParse(descriptor.template.content);
    collectElementData(ast, templateStart, componentTags, emitListeners);
  } catch {
    return { lineStarts, imports, componentTags: [], emitListeners: [] };
  }

  return { lineStarts, imports, componentTags, emitListeners };
}

export function indexVueFile(source: string): VueFileIndex {
  const descriptor = descriptorFor(source);
  return descriptor ? indexVueFileWithDescriptor(source, descriptor) : emptyVueFileIndex(source);
}

function offsetTarget<T extends { range: { start: number; end: number } }>(target: T | undefined, segment: ScriptSegment): T | undefined {
  if (!target) {
    return undefined;
  }

  return {
    ...target,
    range: {
      start: segment.start + target.range.start,
      end: segment.start + target.range.end,
    },
  };
}

function findVueFunctionDeclarationInSegments(segments: ScriptSegment[], offset: number): FunctionDeclarationTarget | undefined {
  for (const segment of segments) {
    if (!containsOffset({ start: segment.start, end: segment.start + segment.content.length }, offset)) {
      continue;
    }

    return offsetTarget(findFunctionDeclarationAt(segment.content, 'component.ts', offset - segment.start), segment);
  }

  return undefined;
}

export function findVueFunctionDeclarationAt(source: string, offset: number): FunctionDeclarationTarget | undefined {
  const descriptor = descriptorFor(source);
  return descriptor ? findVueFunctionDeclarationInSegments(scriptSegments(source, descriptor), offset) : undefined;
}

function scriptSetupSegment(source: string, descriptor: SFCDescriptor): ScriptSegment | undefined {
  if (!descriptor.scriptSetup) {
    return undefined;
  }

  const start = contentStart(source, descriptor.scriptSetup);
  return start >= 0 ? { content: descriptor.scriptSetup.content, start } : undefined;
}

function findVueEmitEventInDescriptor(source: string, descriptor: SFCDescriptor, offset: number): EmitEventTarget | undefined {
  const segment = scriptSetupSegment(source, descriptor);
  if (!segment || !containsOffset({ start: segment.start, end: segment.start + segment.content.length }, offset)) {
    return undefined;
  }

  return offsetTarget(findEmitEventAt(segment.content, 'component.ts', offset - segment.start), segment);
}

export function findVueEmitEventAt(source: string, offset: number): EmitEventTarget | undefined {
  const descriptor = descriptorFor(source);
  return descriptor ? findVueEmitEventInDescriptor(source, descriptor, offset) : undefined;
}

export function findVueEmitEventLocations(source: string, eventName: string): EmitEventLocations {
  const descriptor = descriptorFor(source);
  if (!descriptor) {
    return { declarations: [], calls: [] };
  }

  const segment = scriptSetupSegment(source, descriptor);
  if (!segment) {
    return { declarations: [], calls: [] };
  }

  const locations = findEmitEventLocations(segment.content, 'component.ts', eventName);
  return {
    declarations: locations.declarations.map((range) => ({ start: segment.start + range.start, end: segment.start + range.end })),
    calls: locations.calls.map((range) => ({ start: segment.start + range.start, end: segment.start + range.end })),
  };
}

function findParentEmitListenerInIndex(index: VueFileIndex, offset: number): ParentEmitListenerTarget | undefined {
  const listener = index.emitListeners.find((candidate) => containsOffset(candidate.range, offset));
  if (!listener) {
    return undefined;
  }

  const tag = index.componentTags.find((candidate) => candidate.elementRange.start === listener.elementRange.start
    && candidate.elementRange.end === listener.elementRange.end);
  if (!tag) {
    return undefined;
  }

  const componentImport = index.imports.find((candidate) => isComponentTagForImport(tag.name, candidate.localName));
  return componentImport ? { eventName: listener.eventName, componentImport } : undefined;
}

export function findParentEmitListenerAt(source: string, offset: number): ParentEmitListenerTarget | undefined {
  const descriptor = descriptorFor(source);
  return descriptor ? findParentEmitListenerInIndex(indexVueFileWithDescriptor(source, descriptor), offset) : undefined;
}

export function isComponentTagForImport(tagName: string, importedName: string): boolean {
  const isSupportedComponentTag = /^[A-Z]/.test(tagName) || tagName.includes('-');
  return isSupportedComponentTag && normalizeComponentName(tagName) === normalizeComponentName(importedName);
}

function isMatchingName(name: ts.PropertyName, componentName: string): boolean {
  return (ts.isIdentifier(name) || ts.isStringLiteral(name)) && normalizeComponentName(name.text) === normalizeComponentName(componentName);
}

function isComponentNameProperty(node: ts.PropertyAssignment): boolean {
  if (!isMatchingName(node.name, 'name') || !(ts.isStringLiteral(node.initializer) || ts.isIdentifier(node.initializer))
    || !ts.isObjectLiteralExpression(node.parent)) {
    return false;
  }

  const owner = node.parent.parent;
  if (ts.isExportAssignment(owner)) {
    return true;
  }

  return ts.isCallExpression(owner)
    && ts.isIdentifier(owner.expression)
    && (owner.expression.text === 'defineOptions' || owner.expression.text === 'defineComponent');
}

function isComponentNamePropertyAt(segment: ScriptSegment, offset: number): boolean {
  const sourceFile = createSourceFile(segment.content, 'component.ts');
  let found = false;

  const visit = (node: ts.Node): void => {
    if (found) {
      return;
    }

    if (ts.isPropertyAssignment(node) && isComponentNameProperty(node)) {
      const start = segment.start + node.initializer.getStart(sourceFile);
      const end = segment.start + node.initializer.getEnd();
      if (containsOffset({ start, end }, offset)) {
        found = true;
        return;
      }
    }

    if (ts.isExportAssignment(node)) {
      const localStart = node.getStart(sourceFile);
      const defaultIndex = node.getText(sourceFile).indexOf('default');
      if (defaultIndex >= 0) {
        const start = segment.start + localStart + defaultIndex;
        const end = start + 'default'.length;
        if (containsOffset({ start, end }, offset)) {
          found = true;
          return;
        }
      }
    }

    node.forEachChild(visit);
  };

  sourceFile.forEachChild(visit);
  return found;
}

function isVueComponentEntryInDescriptor(source: string, descriptor: SFCDescriptor, offset: number): boolean {
  const setupBlock = descriptor.scriptSetup;
  if (setupBlock) {
    const openingTagStart = source.lastIndexOf('<script', setupBlock.loc.start.offset);
    const openingTagEnd = source.indexOf('>', openingTagStart);
    const setupStart = openingTagStart >= 0 && openingTagEnd >= openingTagStart
      ? source.indexOf('setup', openingTagStart)
      : -1;
    if (setupStart >= openingTagStart && setupStart < openingTagEnd
      && containsOffset({ start: setupStart, end: setupStart + 'setup'.length }, offset)) {
      return true;
    }
  }

  return scriptSegments(source, descriptor).some((segment) => isComponentNamePropertyAt(segment, offset));
}

export function isVueComponentEntryAt(source: string, _fileName: string, offset: number): boolean {
  const descriptor = descriptorFor(source);
  return Boolean(descriptor && isVueComponentEntryInDescriptor(source, descriptor, offset));
}

export function findVueLookupTargetAt(
  source: string,
  offset: number,
  options: VueLookupOptions,
): VueLookupTarget {
  const descriptor = descriptorFor(source);
  if (!descriptor) {
    return {};
  }

  if (options.emitsEnabled && blockContainsOffset(source, descriptor.template, offset)) {
    const parentListener = findParentEmitListenerInIndex(indexVueFileWithDescriptor(source, descriptor), offset);
    if (parentListener) {
      return { parentListener };
    }
  }

  if (options.emitsEnabled) {
    const emitEvent = findVueEmitEventInDescriptor(source, descriptor, offset);
    if (emitEvent) {
      return { emitEvent };
    }
  }

  if (options.functionsEnabled) {
    const functionTarget = findVueFunctionDeclarationInSegments(scriptSegments(source, descriptor), offset);
    if (functionTarget) {
      return { function: functionTarget };
    }
  }

  return options.componentsEnabled && isVueComponentEntryInDescriptor(source, descriptor, offset)
    ? { componentEntry: true }
    : {};
}
