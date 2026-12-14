import * as ts from 'typescript';
import type { EmitEventLocations, EmitEventTarget, FunctionDeclarationTarget, TextRange } from '../types';
import { containsOffset } from '../utils/text';

function scriptKind(fileName: string): ts.ScriptKind {
  if (fileName.endsWith('.tsx')) {
    return ts.ScriptKind.TSX;
  }

  if (fileName.endsWith('.jsx')) {
    return ts.ScriptKind.JSX;
  }

  if (fileName.endsWith('.js') || fileName.endsWith('.mjs') || fileName.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }

  return ts.ScriptKind.TS;
}

export function createSourceFile(source: string, fileName: string): ts.SourceFile {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, scriptKind(fileName));
}

function visitNodes(node: ts.Node, callback: (candidate: ts.Node) => void): void {
  callback(node);
  node.forEachChild((child) => visitNodes(child, callback));
}

function nodeRange(node: ts.Node): TextRange {
  return { start: node.getStart(), end: node.getEnd() };
}

function isNameAt(node: ts.Node | undefined, offset: number): node is ts.Identifier {
  return Boolean(node && ts.isIdentifier(node) && containsOffset(nodeRange(node), offset));
}

function isFunctionVariableDeclaration(node: ts.VariableDeclaration): boolean {
  return Boolean(node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer)));
}

export function findFunctionDeclarationAt(
  source: string,
  fileName: string,
  offset: number,
): FunctionDeclarationTarget | undefined {
  const sourceFile = createSourceFile(source, fileName);
  let target: FunctionDeclarationTarget | undefined;

  visitNodes(sourceFile, (node) => {
    if (target) {
      return;
    }

    if (ts.isFunctionDeclaration(node) && isNameAt(node.name, offset)) {
      target = { name: node.name.text, range: nodeRange(node.name) };
      return;
    }

    if (ts.isVariableDeclaration(node) && isFunctionVariableDeclaration(node) && isNameAt(node.name, offset)) {
      target = { name: node.name.text, range: nodeRange(node.name) };
      return;
    }

    if (ts.isMethodDeclaration(node) && isNameAt(node.name, offset)) {
      target = { name: node.name.text, range: nodeRange(node.name) };
    }
  });

  return target;
}

function bindingDeclaresName(binding: ts.BindingName, name: string): boolean {
  if (ts.isIdentifier(binding)) {
    return binding.text === name;
  }

  return binding.elements.some((element) => !ts.isOmittedExpression(element) && bindingDeclaresName(element.name, name));
}

function isTopLevelMacroCall(node: ts.CallExpression): boolean {
  const parent = node.parent;
  if (ts.isExpressionStatement(parent)) {
    return ts.isSourceFile(parent.parent);
  }

  return ts.isVariableDeclaration(parent)
    && ts.isVariableDeclarationList(parent.parent)
    && ts.isVariableStatement(parent.parent.parent)
    && ts.isSourceFile(parent.parent.parent.parent);
}

function importsName(sourceFile: ts.SourceFile, name: string): boolean {
  return sourceFile.statements.some((statement) => {
    if (ts.isImportEqualsDeclaration(statement)) {
      return statement.name.text === name;
    }

    if (!ts.isImportDeclaration(statement) || !statement.importClause) {
      return false;
    }

    if (statement.importClause.name?.text === name) {
      return true;
    }

    const bindings = statement.importClause.namedBindings;
    if (!bindings) {
      return false;
    }

    if (ts.isNamespaceImport(bindings)) {
      return bindings.name.text === name;
    }

    return bindings.elements.some((element) => element.name.text === name);
  });
}

function isDefineEmitsCall(node: ts.CallExpression): boolean {
  return ts.isIdentifier(node.expression)
    && node.expression.text === 'defineEmits'
    && isTopLevelMacroCall(node)
    && !importsName(node.getSourceFile(), 'defineEmits')
    && !hasShadowedAlias(node, 'defineEmits');
}

function isTopLevelVariableDeclaration(node: ts.VariableDeclaration): boolean {
  return ts.isVariableDeclarationList(node.parent)
    && ts.isVariableStatement(node.parent.parent)
    && ts.isSourceFile(node.parent.parent.parent);
}

function defineEmitsAliases(sourceFile: ts.SourceFile): Map<string, ts.VariableDeclaration[]> {
  const aliases = new Map<string, ts.VariableDeclaration[]>();

  sourceFile.forEachChild((node) => {
    if (!ts.isVariableStatement(node)) {
      return;
    }

    for (const declaration of node.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer || !isTopLevelVariableDeclaration(declaration)) {
        continue;
      }

      if (ts.isCallExpression(declaration.initializer) && isDefineEmitsCall(declaration.initializer)) {
        aliases.set(declaration.name.text, [declaration]);
      }
    }
  });

  return aliases;
}

function declaresName(node: ts.Node, name: string): boolean {
  if (ts.isVariableDeclaration(node) || ts.isParameter(node)) {
    return bindingDeclaresName(node.name, name);
  }

  if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)
    || ts.isModuleDeclaration(node)) {
    return Boolean(node.name && node.name.text === name);
  }

  return false;
}

function declarationListDeclaresName(
  declarationList: ts.VariableDeclarationList,
  name: string,
  declaration?: ts.VariableDeclaration,
): boolean {
  return declarationList.declarations.some((candidate) => declaresName(candidate, name) && candidate !== declaration);
}

function statementDeclaresName(statement: ts.Statement, name: string, declaration?: ts.VariableDeclaration): boolean {
  if (ts.isVariableStatement(statement)) {
    return declarationListDeclaresName(statement.declarationList, name, declaration);
  }

  return declaresName(statement, name);
}

function loopDeclaresName(node: ts.ForStatement | ts.ForInStatement | ts.ForOfStatement, name: string): boolean {
  const initializer = node.initializer;
  return Boolean(initializer && ts.isVariableDeclarationList(initializer)
    && declarationListDeclaresName(initializer, name));
}

function hasShadowedAlias(call: ts.CallExpression, name: string, declaration?: ts.VariableDeclaration): boolean {
  let current: ts.Node | undefined = call;

  while (current) {
    if (ts.isFunctionLike(current)) {
      if (current.parameters.some((parameter) => declaresName(parameter, name))) {
        return true;
      }
      if ((ts.isFunctionExpression(current) || ts.isFunctionDeclaration(current)) && current.name?.text === name) {
        return true;
      }
    }

    if (ts.isCatchClause(current) && current.variableDeclaration && declaresName(current.variableDeclaration, name)) {
      return true;
    }

    if ((ts.isForStatement(current) || ts.isForInStatement(current) || ts.isForOfStatement(current))
      && loopDeclaresName(current, name)) {
      return true;
    }

    if (ts.isBlock(current) || ts.isSourceFile(current)) {
      if (current.statements.some((statement) => statementDeclaresName(statement, name, declaration))) {
        return true;
      }
    }

    current = current.parent;
  }

  return false;
}

function isDirectDefineEmitsArrayEvent(node: ts.StringLiteral): boolean {
  const array = node.parent;
  const call = array.parent;
  return ts.isArrayLiteralExpression(array)
    && ts.isCallExpression(call)
    && isDefineEmitsCall(call)
    && call.arguments.length === 1
    && call.arguments[0] === array;
}

function isDirectDefineEmitsTypeMember(node: ts.TypeElement): boolean {
  const typeLiteral = node.parent;
  const call = typeLiteral.parent;
  return ts.isTypeLiteralNode(typeLiteral)
    && ts.isCallExpression(call)
    && isDefineEmitsCall(call)
    && call.typeArguments?.length === 1
    && call.typeArguments[0] === typeLiteral;
}

function isEmitCallSignature(node: ts.CallSignatureDeclaration, eventName: string): ts.StringLiteral | undefined {
  const eventParameter = node.parameters[0];
  const eventType = eventParameter?.type;
  return eventType && ts.isLiteralTypeNode(eventType) && ts.isStringLiteral(eventType.literal)
    && eventType.literal.text === eventName
    ? eventType.literal
    : undefined;
}

function eventRange(node: ts.Identifier | ts.StringLiteral): TextRange {
  if (ts.isStringLiteral(node)) {
    return { start: node.getStart() + 1, end: node.getEnd() - 1 };
  }

  return nodeRange(node);
}

function isTypeMember(node: ts.Node): node is ts.PropertySignature | ts.MethodSignature {
  return ts.isPropertySignature(node) || ts.isMethodSignature(node);
}

function isDefineEmitsCallSignature(node: ts.Node): node is ts.CallSignatureDeclaration {
  return ts.isCallSignatureDeclaration(node) && isDirectDefineEmitsTypeMember(node);
}

function isSupportedEmitCall(
  node: ts.CallExpression,
  aliases: Map<string, ts.VariableDeclaration[]>,
): node is ts.CallExpression & { expression: ts.Identifier } {
  if (!ts.isIdentifier(node.expression)) {
    return false;
  }

  const declarations = aliases.get(node.expression.text) ?? [];
  return declarations.length === 1 && !hasShadowedAlias(node, node.expression.text, declarations[0]);
}

function eventNameFromMember(node: ts.PropertySignature | ts.MethodSignature): string | undefined {
  if (!node.name || (!ts.isIdentifier(node.name) && !ts.isStringLiteral(node.name))) {
    return undefined;
  }

  return node.name.text;
}

export function findEmitEventLocations(source: string, fileName: string, eventName: string): EmitEventLocations {
  const sourceFile = createSourceFile(source, fileName);
  const aliases = defineEmitsAliases(sourceFile);
  const declarations: TextRange[] = [];
  const calls: TextRange[] = [];

  visitNodes(sourceFile, (node) => {
    if (ts.isStringLiteral(node) && node.text === eventName && isDirectDefineEmitsArrayEvent(node)) {
      declarations.push(eventRange(node));
      return;
    }

    if (isTypeMember(node) && eventNameFromMember(node) === eventName && isDirectDefineEmitsTypeMember(node)) {
      declarations.push(eventRange(node.name as ts.Identifier | ts.StringLiteral));
      return;
    }

    if (isDefineEmitsCallSignature(node)) {
      const eventLiteral = isEmitCallSignature(node, eventName);
      if (eventLiteral) {
        declarations.push(eventRange(eventLiteral));
      }
      return;
    }

    if (!ts.isCallExpression(node) || !isSupportedEmitCall(node, aliases)) {
      return;
    }

    const eventArgument = node.arguments[0];
    if (eventArgument && ts.isStringLiteral(eventArgument) && eventArgument.text === eventName) {
      calls.push(eventRange(eventArgument));
    }
  });

  return { declarations, calls };
}

export function findEmitEventAt(source: string, fileName: string, offset: number): EmitEventTarget | undefined {
  const sourceFile = createSourceFile(source, fileName);
  const aliases = defineEmitsAliases(sourceFile);
  let target: EmitEventTarget | undefined;

  visitNodes(sourceFile, (node) => {
    if (target) {
      return;
    }

    if (ts.isCallExpression(node) && isSupportedEmitCall(node, aliases)) {
      const eventArgument = node.arguments[0];
      if (eventArgument && ts.isStringLiteral(eventArgument) && containsOffset(nodeRange(eventArgument), offset)) {
        target = { eventName: eventArgument.text, range: eventRange(eventArgument) };
        return;
      }
    }

    if (ts.isStringLiteral(node) && containsOffset(nodeRange(node), offset) && isDirectDefineEmitsArrayEvent(node)) {
      target = { eventName: node.text, range: eventRange(node) };
      return;
    }

    if (isTypeMember(node) && node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
      && containsOffset(nodeRange(node.name), offset) && isDirectDefineEmitsTypeMember(node)) {
      target = { eventName: node.name.text, range: eventRange(node.name) };
      return;
    }

    if (isDefineEmitsCallSignature(node) && node.parameters[0]?.type && ts.isLiteralTypeNode(node.parameters[0].type)
      && ts.isStringLiteral(node.parameters[0].type.literal)
      && containsOffset(nodeRange(node.parameters[0].type.literal), offset)) {
      target = {
        eventName: node.parameters[0].type.literal.text,
        range: eventRange(node.parameters[0].type.literal),
      };
    }
  });

  return target;
}

export function findImportDeclarationRanges(source: string, fileName: string): TextRange[] {
  const sourceFile = createSourceFile(source, fileName);
  const ranges: TextRange[] = [];

  sourceFile.forEachChild((node) => {
    if (ts.isImportDeclaration(node)) {
      ranges.push(nodeRange(node));
    }
  });

  return ranges;
}

export function isImportPosition(source: string, fileName: string, offset: number): boolean {
  return findImportDeclarationRanges(source, fileName).some((range) => containsOffset(range, offset));
}
