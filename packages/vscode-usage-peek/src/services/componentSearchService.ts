import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ComponentImport, ComponentTagUsage, VueFileIndex } from '../types';
import { importSourceBases, moduleFileCandidates } from '../utils/importPaths';
import { locationFromLineStarts, locationKey } from '../utils/locations';
import { Logger } from '../utils/logger';
import { matchingComponentTags, matchingEmitListeners } from './componentMatchers';
import { findChildEmitTargetRanges } from './directEmitNavigation';
import { readPathMappings, type PathMapping } from '../utils/tsconfig';
import { VueFileCache } from './vueFileCache';

interface IndexedComponentUsage {
  targetKey: string;
  order: number;
  uri: vscode.Uri;
  index: VueFileIndex;
  tag: ComponentTagUsage;
}

class ComponentUsageIndex {
  private readonly byComponent = new Map<string, IndexedComponentUsage[]>();
  private readonly byImporter = new Map<string, IndexedComponentUsage[]>();

  find(componentUri: vscode.Uri): readonly IndexedComponentUsage[] {
    return this.byComponent.get(componentKey(componentUri)) ?? [];
  }

  replace(importerUri: vscode.Uri, usages: IndexedComponentUsage[]): void {
    const importerKey = importerUri.toString();
    const previous = this.byImporter.get(importerKey) ?? [];

    for (const usage of previous) {
      const componentUsages = this.byComponent.get(usage.targetKey);
      if (!componentUsages) {
        continue;
      }

      const remaining = componentUsages.filter((candidate) => candidate !== usage);
      if (remaining.length > 0) {
        this.byComponent.set(usage.targetKey, remaining);
      } else {
        this.byComponent.delete(usage.targetKey);
      }
    }

    if (usages.length === 0) {
      this.byImporter.delete(importerKey);
      return;
    }

    this.byImporter.set(importerKey, usages);
    for (const usage of usages) {
      const componentUsages = this.byComponent.get(usage.targetKey) ?? [];
      componentUsages.push(usage);
      componentUsages.sort((left, right) => left.order - right.order);
      this.byComponent.set(usage.targetKey, componentUsages);
    }
  }
}

function cancellationRequested(token?: vscode.CancellationToken): boolean {
  return Boolean(token?.isCancellationRequested);
}

function componentKey(uri: vscode.Uri): string {
  return path.resolve(uri.fsPath);
}

function awaitUnlessCancelled<T>(promise: Promise<T>, token?: vscode.CancellationToken): Promise<T | undefined> {
  if (!token) {
    return promise;
  }

  if (token.isCancellationRequested) {
    return Promise.resolve(undefined);
  }

  return new Promise<T | undefined>((resolve, reject) => {
    const subscription = token.onCancellationRequested(() => {
      subscription.dispose();
      resolve(undefined);
    });
    void promise.then(
      (value) => {
        subscription.dispose();
        resolve(value);
      },
      (error: unknown) => {
        subscription.dispose();
        reject(error);
      },
    );
  });
}

async function fileExists(uri: vscode.Uri): Promise<boolean> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return (stat.type & vscode.FileType.File) !== 0;
  } catch {
    return false;
  }
}

async function parseWorkspacePathMappings(workspaceFolder: vscode.WorkspaceFolder): Promise<PathMapping[]> {
  const configUri = vscode.Uri.joinPath(workspaceFolder.uri, 'tsconfig.json');
  try {
    await vscode.workspace.fs.stat(configUri);
    return readPathMappings(configUri.fsPath);
  } catch {
    return [];
  }
}

export class ComponentSearchService implements vscode.Disposable {
  private vueFiles: vscode.Uri[] | undefined;
  private vueFilesLoad: Promise<vscode.Uri[]> | undefined;
  private componentUsages: ComponentUsageIndex | undefined;
  private componentUsagesLoad: Promise<ComponentUsageIndex> | undefined;
  private readonly pathMappings = new Map<string, PathMapping[]>();
  private resolvedImports = new WeakMap<ComponentImport, Promise<vscode.Uri | undefined>>();
  private readonly vueFileOrders = new Map<string, number>();
  private readonly fileRefreshes = new Map<string, number>();
  private workspaceGeneration = 0;
  private readonly subscriptions: vscode.Disposable[];

  constructor(
    private readonly cache: VueFileCache,
    private readonly logger: Logger,
    private readonly cacheEnabled: () => boolean,
  ) {
    const vueFileWatcher = vscode.workspace.createFileSystemWatcher('**/*.vue');
    this.subscriptions = [
      vueFileWatcher,
      vueFileWatcher.onDidChange((uri) => this.refreshChangedVueFile(uri)),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.languageId === 'vue') {
          this.refreshChangedVueFile(event.document.uri);
        }
      }),
      vscode.workspace.onDidCreateFiles(() => this.invalidateWorkspaceIndex()),
      vscode.workspace.onDidDeleteFiles(() => this.invalidateWorkspaceIndex()),
      vscode.workspace.onDidRenameFiles(() => this.invalidateWorkspaceIndex()),
      vscode.workspace.onDidSaveTextDocument((document) => {
        if (path.basename(document.fileName) === 'tsconfig.json') {
          this.invalidateWorkspaceIndex();
        }
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('usagePeek.cache.enabled')) {
          this.invalidateWorkspaceIndex();
        }
      }),
    ];
  }

  dispose(): void {
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.invalidateWorkspaceIndex();
  }

  clear(): void {
    this.invalidateWorkspaceIndex();
  }

  async warmup(): Promise<void> {
    if (!this.cacheEnabled()) {
      return;
    }

    try {
      await this.componentUsageIndex();
    } catch (error) {
      this.logger.error('Unable to build the Vue component index.', error);
    }
  }

  async findComponentUsages(
    componentUri: vscode.Uri,
    token?: vscode.CancellationToken,
  ): Promise<vscode.Location[]> {
    const usages = await this.findImportedComponentTags(componentUri, token);
    return deduplicate(usages.map((usage) => locationFromLineStarts(usage.uri, usage.index.lineStarts, usage.tag.range)));
  }

  async findEmitListeners(
    componentUri: vscode.Uri,
    eventName: string,
    token?: vscode.CancellationToken,
  ): Promise<vscode.Location[]> {
    const usages = await this.findImportedComponentTags(componentUri, token);
    const locations: vscode.Location[] = [];

    for (const usage of usages) {
      if (cancellationRequested(token)) {
        return [];
      }

      const listeners = matchingEmitListeners(usage.index.emitListeners, eventName, usage.tag.elementRange);
      locations.push(...listeners.map((listener) => locationFromLineStarts(usage.uri, usage.index.lineStarts, listener.range)));
    }

    return deduplicate(locations);
  }

  async findChildEmitTargets(
    parentUri: vscode.Uri,
    componentImport: ComponentImport,
    eventName: string,
    token?: vscode.CancellationToken,
  ): Promise<vscode.Location[]> {
    if (cancellationRequested(token)) {
      return [];
    }

    const childUri = await this.resolveComponentImport(parentUri, componentImport);
    if (!childUri || cancellationRequested(token)) {
      return [];
    }

    const child = await this.cache.getWithSource(childUri);
    if (cancellationRequested(token)) {
      return [];
    }

    const ranges = findChildEmitTargetRanges(child.source, eventName);
    return deduplicate(ranges.map((range) => locationFromLineStarts(childUri, child.index.lineStarts, range)));
  }

  private async findImportedComponentTags(
    componentUri: vscode.Uri,
    token?: vscode.CancellationToken,
  ): Promise<readonly IndexedComponentUsage[]> {
    const index = await this.componentUsageIndex(token);
    if (!index || cancellationRequested(token)) {
      return [];
    }

    return index.find(componentUri);
  }

  private async componentUsageIndex(token?: vscode.CancellationToken): Promise<ComponentUsageIndex | undefined> {
    const generation = this.workspaceGeneration;
    const index = await awaitUnlessCancelled(this.loadComponentUsageIndex(), token);
    if (!index || cancellationRequested(token)) {
      return undefined;
    }

    return generation === this.workspaceGeneration ? index : this.componentUsageIndex(token);
  }

  private loadComponentUsageIndex(): Promise<ComponentUsageIndex> {
    if (!this.cacheEnabled()) {
      return this.buildComponentUsageIndex();
    }

    if (this.componentUsages) {
      return Promise.resolve(this.componentUsages);
    }

    if (this.componentUsagesLoad) {
      return this.componentUsagesLoad;
    }

    const generation = this.workspaceGeneration;
    const load = this.buildComponentUsageIndex();
    this.componentUsagesLoad = load;
    void load.then(
      (index) => {
        if (generation === this.workspaceGeneration && this.cacheEnabled()) {
          this.componentUsages = index;
        }
      },
      () => undefined,
    ).finally(() => {
      if (this.componentUsagesLoad === load) {
        this.componentUsagesLoad = undefined;
      }
    });
    return load;
  }

  private async buildComponentUsageIndex(): Promise<ComponentUsageIndex> {
    const index = new ComponentUsageIndex();
    const files = await this.workspaceVueFiles();
    files.forEach((uri, order) => this.vueFileOrders.set(uri.toString(), order));

    for (const uri of files) {
      try {
        index.replace(uri, await this.indexWorkspaceFile(uri));
      } catch (error) {
        this.logger.error(`Unable to inspect ${uri.fsPath}.`, error);
      }
    }

    return index;
  }

  private async indexWorkspaceFile(uri: vscode.Uri): Promise<IndexedComponentUsage[]> {
    const index = await this.cache.get(uri);
    const order = this.vueFileOrders.get(uri.toString()) ?? Number.MAX_SAFE_INTEGER;
    const usages: IndexedComponentUsage[] = [];

    for (const imported of index.imports) {
      const targetUri = await this.resolveComponentImport(uri, imported);
      if (!targetUri) {
        continue;
      }

      for (const tag of matchingComponentTags(index.componentTags, imported)) {
        usages.push({
          targetKey: componentKey(targetUri),
          order,
          uri,
          index,
          tag,
        });
      }
    }

    return usages;
  }

  private workspaceVueFiles(): Promise<vscode.Uri[]> {
    if (!this.cacheEnabled()) {
      return this.findWorkspaceVueFiles();
    }

    if (this.vueFiles) {
      return Promise.resolve(this.vueFiles);
    }

    if (this.vueFilesLoad) {
      return this.vueFilesLoad;
    }

    const load = this.findWorkspaceVueFiles();
    this.vueFilesLoad = load;
    void load.then(
      (files) => {
        if (this.vueFilesLoad === load && this.cacheEnabled()) {
          this.vueFiles = files;
        }
      },
      () => undefined,
    ).finally(() => {
      if (this.vueFilesLoad === load) {
        this.vueFilesLoad = undefined;
      }
    });
    return load;
  }

  private findWorkspaceVueFiles(): Promise<vscode.Uri[]> {
    return Promise.resolve(vscode.workspace.findFiles(
      '**/*.vue',
      '**/{node_modules,.git,dist,coverage}/**',
    ));
  }

  private async workspacePathMappings(workspaceFolder: vscode.WorkspaceFolder): Promise<PathMapping[]> {
    const key = workspaceFolder.uri.toString();
    if (this.cacheEnabled() && this.pathMappings.has(key)) {
      return this.pathMappings.get(key) ?? [];
    }

    const mappings = await parseWorkspacePathMappings(workspaceFolder);
    if (this.cacheEnabled()) {
      this.pathMappings.set(key, mappings);
    }
    return mappings;
  }

  private refreshChangedVueFile(uri: vscode.Uri): void {
    this.cache.invalidate(uri);
    if (!vscode.workspace.getWorkspaceFolder(uri)) {
      return;
    }

    if (this.componentUsagesLoad) {
      this.invalidateComponentUsageIndex();
      return;
    }

    this.refreshVueFile(uri);
  }

  private refreshVueFile(uri: vscode.Uri): void {
    if (!this.cacheEnabled() || !this.vueFileOrders.has(uri.toString())) {
      return;
    }

    if (!this.componentUsages) {
      if (this.componentUsagesLoad) {
        this.invalidateComponentUsageIndex();
      }
      return;
    }

    const key = uri.toString();
    const refresh = (this.fileRefreshes.get(key) ?? 0) + 1;
    this.fileRefreshes.set(key, refresh);
    const index = this.componentUsages;

    void this.indexWorkspaceFile(uri).then(
      (usages) => {
        if (this.componentUsages === index && this.fileRefreshes.get(key) === refresh) {
          index.replace(uri, usages);
        }
      },
      (error: unknown) => {
        if (this.componentUsages === index && this.fileRefreshes.get(key) === refresh) {
          index.replace(uri, []);
          this.logger.error(`Unable to inspect ${uri.fsPath}.`, error);
        }
      },
    );
  }

  private invalidateWorkspaceIndex(): void {
    this.invalidateComponentUsageIndex();
    this.vueFiles = undefined;
    this.vueFilesLoad = undefined;
    this.pathMappings.clear();
    this.resolvedImports = new WeakMap<ComponentImport, Promise<vscode.Uri | undefined>>();
    this.vueFileOrders.clear();
  }

  private invalidateComponentUsageIndex(): void {
    this.workspaceGeneration += 1;
    this.componentUsages = undefined;
    this.componentUsagesLoad = undefined;
    this.fileRefreshes.clear();
  }

  private resolveComponentImport(importerUri: vscode.Uri, imported: ComponentImport): Promise<vscode.Uri | undefined> {
    if (!this.cacheEnabled()) {
      return this.resolveComponentImportSource(importerUri, imported.source);
    }

    const cached = this.resolvedImports.get(imported);
    if (cached) {
      return cached;
    }

    const resolved = this.resolveComponentImportSource(importerUri, imported.source);
    this.resolvedImports.set(imported, resolved);
    return resolved;
  }

  private async resolveComponentImportSource(importerUri: vscode.Uri, source: string): Promise<vscode.Uri | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(importerUri);
    const mappings = workspaceFolder ? await this.workspacePathMappings(workspaceFolder) : [];
    const candidates = importSourceBases(
      importerUri.fsPath,
      workspaceFolder?.uri.fsPath,
      source,
      mappings,
    ).flatMap((basePath) => moduleFileCandidates(basePath, ['.vue']));

    return this.firstExistingCandidate(candidates);
  }

  private async firstExistingCandidate(candidates: string[]): Promise<vscode.Uri | undefined> {
    for (const candidate of candidates) {
      const uri = vscode.Uri.file(candidate);
      if (await fileExists(uri)) {
        return uri;
      }
    }

    return undefined;
  }
}

function deduplicate(locations: vscode.Location[]): vscode.Location[] {
  return [...new Map(locations.map((location) => [locationKey(location), location])).values()];
}
