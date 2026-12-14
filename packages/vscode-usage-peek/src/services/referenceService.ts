import * as vscode from 'vscode';
import { findImportDeclarationRanges } from '../analyzers/typescriptAnalyzer';
import type { FunctionDeclarationTarget, TextRange } from '../types';
import { locationKey } from '../utils/locations';
import { containsOffset, lineStartOffsets, offsetAtLineAndCharacter } from '../utils/text';

interface ImportIndex {
  lineStarts: Uint32Array;
  ranges: TextRange[];
}

export class ReferenceService implements vscode.Disposable {
  private readonly importIndexes = new Map<string, Promise<ImportIndex>>();
  private readonly subscriptions: vscode.Disposable[];

  constructor() {
    const sourceFileWatcher = vscode.workspace.createFileSystemWatcher('**/*.{ts,tsx,js,jsx,mjs,cjs,vue}');
    this.subscriptions = [
      sourceFileWatcher,
      sourceFileWatcher.onDidChange((uri) => this.invalidate(uri)),
      vscode.workspace.onDidChangeTextDocument((event) => this.invalidate(event.document.uri)),
      vscode.workspace.onDidSaveTextDocument((document) => this.invalidate(document.uri)),
      vscode.workspace.onDidCreateFiles(() => this.clear()),
      vscode.workspace.onDidDeleteFiles(() => this.clear()),
      vscode.workspace.onDidRenameFiles(() => this.clear()),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.clear();
  }

  async findFunctionUsages(
    document: vscode.TextDocument,
    position: vscode.Position,
    target: FunctionDeclarationTarget,
    excludeDeclaration: boolean,
    excludeImports: boolean,
    token?: vscode.CancellationToken,
  ): Promise<vscode.Location[]> {
    const references = await vscode.commands.executeCommand<vscode.Location[] | undefined>(
      'vscode.executeReferenceProvider',
      document.uri,
      position,
    );

    if (token?.isCancellationRequested || !references) {
      return [];
    }

    const declarationRange = new vscode.Range(
      document.positionAt(target.range.start),
      document.positionAt(target.range.end),
    );
    const filtered: vscode.Location[] = [];

    for (const reference of references) {
      if (token?.isCancellationRequested) {
        return [];
      }

      if (excludeDeclaration && reference.uri.toString() === document.uri.toString()
        && reference.range.intersection(declarationRange)) {
        continue;
      }

      if (excludeImports && await this.isImportReference(reference)) {
        continue;
      }

      if (token?.isCancellationRequested) {
        return [];
      }

      filtered.push(reference);
    }

    return [...new Map(filtered.map((location) => [locationKey(location), location])).values()];
  }

  private async isImportReference(location: vscode.Location): Promise<boolean> {
    try {
      const index = await this.importIndex(location.uri);
      const offset = offsetAtLineAndCharacter(index.lineStarts, location.range.start.line, location.range.start.character);
      return index.ranges.some((range) => containsOffset(range, offset));
    } catch {
      return false;
    }
  }

  private importIndex(uri: vscode.Uri): Promise<ImportIndex> {
    const key = uri.toString();
    const cached = this.importIndexes.get(key);
    if (cached) {
      return cached;
    }

    const load = this.createImportIndex(uri);
    this.importIndexes.set(key, load);
    void load.catch(() => {
      if (this.importIndexes.get(key) === load) {
        this.importIndexes.delete(key);
      }
    });
    return load;
  }

  private async createImportIndex(uri: vscode.Uri): Promise<ImportIndex> {
    const document = vscode.workspace.textDocuments.find((item) => item.uri.toString() === uri.toString());
    const source = document
      ? document.getText()
      : Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
    return {
      lineStarts: lineStartOffsets(source),
      ranges: findImportDeclarationRanges(source, document?.fileName ?? uri.fsPath),
    };
  }

  private invalidate(uri: vscode.Uri): void {
    this.importIndexes.delete(uri.toString());
  }

  private clear(): void {
    this.importIndexes.clear();
  }
}
