import * as vscode from 'vscode';
import { indexVueFile } from '../analyzers/vueSfcAnalyzer';
import type { VueFileIndex } from '../types';

export interface VueFileSource {
  source: string;
  index: VueFileIndex;
}

export class VueFileCache implements vscode.Disposable {
  private readonly cache = new Map<string, Promise<VueFileIndex>>();
  private readonly subscriptions: vscode.Disposable[];

  constructor(private readonly enabled: () => boolean) {
    const vueFileWatcher = vscode.workspace.createFileSystemWatcher('**/*.vue');
    this.subscriptions = [
      vueFileWatcher,
      vueFileWatcher.onDidChange((uri) => this.invalidate(uri)),
      vscode.workspace.onDidChangeTextDocument((event) => this.invalidate(event.document.uri)),
      vscode.workspace.onDidSaveTextDocument((document) => this.invalidate(document.uri)),
      vscode.workspace.onDidCreateFiles(() => this.clear()),
      vscode.workspace.onDidDeleteFiles(() => this.clear()),
      vscode.workspace.onDidRenameFiles(() => this.clear()),
    ];
  }

  get(documentUri: vscode.Uri): Promise<VueFileIndex> {
    return this.index(documentUri);
  }

  async getWithSource(documentUri: vscode.Uri): Promise<VueFileSource> {
    const source = await this.readSource(documentUri);
    return { source, index: await this.index(documentUri, source) };
  }

  async readSource(documentUri: vscode.Uri): Promise<string> {
    const document = vscode.workspace.textDocuments.find((item) => item.uri.toString() === documentUri.toString());
    if (document) {
      return document.getText();
    }

    return Buffer.from(await vscode.workspace.fs.readFile(documentUri)).toString('utf8');
  }

  invalidate(uri: vscode.Uri): void {
    this.cache.delete(uri.toString());
  }

  clear(): void {
    this.cache.clear();
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.clear();
  }

  private index(documentUri: vscode.Uri, source?: string): Promise<VueFileIndex> {
    if (!this.enabled()) {
      return this.createIndex(documentUri, source);
    }

    const key = documentUri.toString();
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }

    const load = this.createIndex(documentUri, source);
    this.cache.set(key, load);
    void load.catch(() => {
      if (this.cache.get(key) === load) {
        this.cache.delete(key);
      }
    });
    return load;
  }

  private async createIndex(documentUri: vscode.Uri, source?: string): Promise<VueFileIndex> {
    return indexVueFile(source ?? await this.readSource(documentUri));
  }
}
