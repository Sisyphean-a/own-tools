import { baseParse, NodeTypes, type ElementNode, type RootNode, type TemplateChildNode } from '@vue/compiler-dom';
import { parse } from '@vue/compiler-sfc';
import * as ts from 'typescript';
import type { TextRange } from '../types';
import { createSourceFile } from './typescriptAnalyzer';
import { moduleSourcePath } from '../utils/importPaths';

export interface StaticImportBinding {
  localName: string;
  importedName: string;
  source: string;
  range: TextRange;
}

export interface VueTemplateImportUse {
  name: string;
  range: TextRange;
}

export interface StaticImportUse {
  name: string;
  range: TextRange;
}

export interface StaticAssetReExport {
  exportedName: string;
  source: string;
  range: TextRange;
  sourceRange: TextRange;
}

interface ScriptSegment {
  content: string;
  start: number;
}

const STATIC_ASSET_EXTENSION = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i;

export function isStaticAssetSource(source: string): boolean {
  return STATIC_ASSET_EXTENSION.test(moduleSourcePath(source));
}

export function findStaticImportBindings(source: string, fileName: string): StaticImportBinding[] {
  const bindings: StaticImportBinding[] = [];

  for (const segment of scriptSegments(source, fileName)) {
    const sourceFile = createSourceFile(segment.content, fileName.endsWith('.vue') ? 'component.ts' : fileName);
    sourceFile.forEachChild((node) => collectImportBindings(node, sourceFile, segment.start, bindings));
  }

  return bindings;
}

export function findStaticImportUses(
  source: string,
  fileName: string,
  importedNames: ReadonlySet<string>,
): StaticImportUse[] {
  const uses: StaticImportUse[] = [];
  if (importedNames.size === 0) {
    return uses;
  }

  for (const segment of scriptSegments(source, fileName)) {
    const sourceFile = createSourceFile(segment.content, fileName.endsWith('.vue') ? 'component.ts' : fileName);
    sourceFile.statements.forEach((statement) => {
      if (!ts.isVariableStatement(statement)) {
        return;
      }

      statement.declarationList.declarations.forEach((declaration) => {
        if (declaration.initializer) {
          collectModuleInitializerImportUses(declaration.initializer, sourceFile, segment.start, importedNames, uses);
        }
      });
    });
  }

  return uses;
}

export function findVueTemplateImportUses(
  source: string,
  importedNames: ReadonlySet<string>,
): VueTemplateImportUse[] {
  const { descriptor, errors } = parse(source, { sourceMap: false });
  if (errors.length > 0 || !descriptor.template || importedNames.size === 0) {
    return [];
  }

  const templateStart = source.indexOf(descriptor.template.content, descriptor.template.loc.start.offset);
  if (templateStart < 0) {
    return [];
  }

  try {
    const uses: VueTemplateImportUse[] = [];
    collectTemplateImportUses(baseParse(descriptor.template.content), templateStart, importedNames, uses);
    return uses;
  } catch {
    return [];
  }
}

export function findStaticAssetReExports(source: string, fileName: string): StaticAssetReExport[] {
  const sourceFile = createSourceFile(source, fileName);
  const assetReExports: StaticAssetReExport[] = [];

  sourceFile.forEachChild((node) => {
    if (!ts.isExportDeclaration(node)) {
      return;
    }

    const moduleSpecifier = node.moduleSpecifier;
    const exportClause = node.exportClause;
    if (node.isTypeOnly || !moduleSpecifier || !ts.isStringLiteral(moduleSpecifier) || !isStaticAssetSource(moduleSpecifier.text)
      || !exportClause || !ts.isNamedExports(exportClause)) {
      return;
    }

    for (const exported of exportClause.elements) {
      if (!exported.isTypeOnly) {
        assetReExports.push({
          exportedName: exported.name.text,
          source: moduleSpecifier.text,
          range: { start: exported.name.getStart(sourceFile), end: exported.name.getEnd() },
          sourceRange: { start: moduleSpecifier.getStart(sourceFile), end: moduleSpecifier.getEnd() },
        });
      }
    }
  });

  return assetReExports;
}

export function findStaticAssetReExport(
  source: string,
  fileName: string,
  exportedName: string,
): StaticAssetReExport | undefined {
  return findStaticAssetReExports(source, fileName).find((item) => item.exportedName === exportedName);
}

export function findStaticAssetReExportSource(
  source: string,
  fileName: string,
  exportedName: string,
): string | undefined {
  return findStaticAssetReExport(source, fileName, exportedName)?.source;
}

function collectModuleInitializerImportUses(
  node: ts.Node,
  sourceFile: ts.SourceFile,
  segmentStart: number,
  importedNames: ReadonlySet<string>,
  uses: StaticImportUse[],
): void {
  if (ts.isFunctionLike(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node) || ts.isTypeNode(node)) {
    return;
  }

  if (ts.isIdentifier(node) && importedNames.has(node.text) && isImportValueIdentifier(node)) {
    const start = segmentStart + node.getStart(sourceFile);
    uses.push({ name: node.text, range: { start, end: start + node.getEnd() - node.getStart(sourceFile) } });
  }

  node.forEachChild((child) => collectModuleInitializerImportUses(child, sourceFile, segmentStart, importedNames, uses));
}

function isImportValueIdentifier(node: ts.Identifier): boolean {
  return !(ts.isPropertyAssignment(node.parent) && node.parent.name === node)
    && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node);
}

function collectTemplateImportUses(
  node: TemplateChildNode | RootNode,
  templateStart: number,
  importedNames: ReadonlySet<string>,
  uses: VueTemplateImportUse[],
): void {
  if (node.type === NodeTypes.ROOT) {
    node.children.forEach((child) => collectTemplateImportUses(child, templateStart, importedNames, uses));
    return;
  }

  if (node.type !== NodeTypes.ELEMENT) {
    return;
  }

  const element = node as ElementNode;
  for (const property of element.props) {
    if (property.type !== NodeTypes.DIRECTIVE || property.name !== 'bind' || !property.exp
      || property.exp.type !== NodeTypes.SIMPLE_EXPRESSION || property.exp.isStatic
      || !isIdentifier(property.exp.content) || !importedNames.has(property.exp.content)) {
      continue;
    }

    const expressionOffset = property.loc.source.indexOf(property.exp.content);
    if (expressionOffset >= 0) {
      const start = templateStart + property.loc.start.offset + expressionOffset;
      uses.push({ name: property.exp.content, range: { start, end: start + property.exp.content.length } });
    }
  }

  element.children.forEach((child) => collectTemplateImportUses(child, templateStart, importedNames, uses));
}

function isIdentifier(value: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(value);
}

function scriptSegments(source: string, fileName: string): ScriptSegment[] {
  if (!fileName.endsWith('.vue')) {
    return [{ content: source, start: 0 }];
  }

  const { descriptor, errors } = parse(source, { sourceMap: false });
  if (errors.length > 0) {
    return [];
  }

  const segments: ScriptSegment[] = [];
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) {
      continue;
    }

    const start = source.indexOf(block.content, block.loc.start.offset);
    if (start >= 0) {
      segments.push({ content: block.content, start });
    }
  }

  return segments;
}

function collectImportBindings(
  node: ts.Node,
  sourceFile: ts.SourceFile,
  segmentStart: number,
  bindings: StaticImportBinding[],
): void {
  if (!ts.isImportDeclaration(node)) {
    return;
  }

  const importClause = node.importClause;
  const moduleSpecifier = node.moduleSpecifier;
  if (!importClause || (!importClause.name && !importClause.namedBindings)
    || importClause.isTypeOnly || !ts.isStringLiteral(moduleSpecifier)) {
    return;
  }

  const source = moduleSpecifier.text;
  if (importClause.name) {
    addBinding(importClause.name, 'default', source, sourceFile, segmentStart, bindings);
  }

  if (!importClause.namedBindings) {
    return;
  }

  if (ts.isNamespaceImport(importClause.namedBindings)) {
    addBinding(importClause.namedBindings.name, '*', source, sourceFile, segmentStart, bindings);
    return;
  }

  for (const element of importClause.namedBindings.elements) {
    if (!element.isTypeOnly) {
      addBinding(element.name, element.propertyName?.text ?? element.name.text, source, sourceFile, segmentStart, bindings);
    }
  }
}

function addBinding(
  name: ts.Identifier,
  importedName: string,
  source: string,
  sourceFile: ts.SourceFile,
  segmentStart: number,
  bindings: StaticImportBinding[],
): void {
  bindings.push({
    localName: name.text,
    importedName,
    source,
    range: {
      start: segmentStart + name.getStart(sourceFile),
      end: segmentStart + name.getEnd(),
    },
  });
}
