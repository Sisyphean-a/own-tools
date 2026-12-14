import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  findStaticAssetReExport,
  findStaticAssetReExports,
  findStaticImportBindings,
  findStaticImportUses,
  findVueTemplateImportUses,
  isStaticAssetSource,
  type StaticImportBinding,
} from '../analyzers/staticAssetAnalyzer';
import { importSourceBases, moduleFileCandidates } from '../utils/importPaths';
import { readPathMappings, type PathMapping } from '../utils/tsconfig';

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts', '.mjs', '.cjs', '.vue'];

interface ResolutionContext {
  pathMappings: Map<string, Promise<PathMapping[] | undefined>>;
  resolvedSources: Map<string, Promise<vscode.Uri | undefined>>;
  sourceContents: Map<string, Promise<string>>;
}

interface StaticAssetLinkTarget {
  uri: vscode.Uri;
  range?: { start: number; end: number };
}

export interface StaticAssetImportTarget {
  uri: string;
  start: number;
  end: number;
}

export const OPEN_STATIC_ASSET_IMPORT_COMMAND = 'usagePeek.openStaticAssetImport';

export class StaticAssetLinkProvider implements vscode.DocumentLinkProvider {
  constructor(private readonly enabled: () => boolean) {}

  async provideDocumentLinks(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<vscode.DocumentLink[]> {
    if (!this.enabled() || token.isCancellationRequested) {
      return [];
    }

    const resolution: ResolutionContext = {
      pathMappings: new Map(),
      resolvedSources: new Map(),
      sourceContents: new Map(),
    };
    const source = document.getText();
    const links: vscode.DocumentLink[] = [];
    const linkedImports = new Map<string, StaticImportBinding>();
    for (const binding of findStaticImportBindings(source, document.fileName)) {
      if (token.isCancellationRequested) {
        return [];
      }

      const target = await this.linkTarget(document.uri, binding, resolution, token);
      if (target) {
        linkedImports.set(binding.localName, binding);
        links.push(new vscode.DocumentLink(
          new vscode.Range(document.positionAt(binding.range.start), document.positionAt(binding.range.end)),
          target.range ? staticAssetImportCommandTarget(target.uri, target.range) : target.uri,
        ));
      }
    }

    for (const reExport of findStaticAssetReExports(source, document.fileName)) {
      if (token.isCancellationRequested) {
        return [];
      }

      const target = await this.resolveSource(document.uri, reExport.source, resolution, token);
      if (target) {
        for (const range of [reExport.range, reExport.sourceRange]) {
          links.push(new vscode.DocumentLink(
            new vscode.Range(document.positionAt(range.start), document.positionAt(range.end)),
            target,
          ));
        }
      }
    }

    const importedNames = new Set(linkedImports.keys());
    for (const use of findStaticImportUses(source, document.fileName, importedNames)) {
      const binding = linkedImports.get(use.name);
      if (binding) {
        links.push(new vscode.DocumentLink(
          new vscode.Range(document.positionAt(use.range.start), document.positionAt(use.range.end)),
          staticAssetImportCommandTarget(document.uri, binding.range),
        ));
      }
    }

    if (document.languageId === 'vue') {
      for (const use of findVueTemplateImportUses(source, importedNames)) {
        const binding = linkedImports.get(use.name);
        if (binding) {
          links.push(new vscode.DocumentLink(
            new vscode.Range(document.positionAt(use.range.start), document.positionAt(use.range.end)),
            staticAssetImportCommandTarget(document.uri, binding.range),
          ));
        }
      }
    }

    return links;
  }

  private async linkTarget(
    importerUri: vscode.Uri,
    binding: StaticImportBinding,
    resolution: ResolutionContext,
    token: vscode.CancellationToken,
  ): Promise<StaticAssetLinkTarget | undefined> {
    if (isStaticAssetSource(binding.source)) {
      const assetUri = await this.resolveSource(importerUri, binding.source, resolution, token);
      return assetUri ? { uri: assetUri } : undefined;
    }

    const sourceUri = await this.resolveSource(importerUri, binding.source, resolution, token);
    if (!sourceUri || token.isCancellationRequested) {
      return undefined;
    }

    const reExport = findStaticAssetReExport(
      await this.readSource(sourceUri, resolution),
      sourceUri.fsPath,
      binding.importedName,
    );
    if (!reExport || token.isCancellationRequested) {
      return undefined;
    }

    const assetUri = await this.resolveSource(sourceUri, reExport.source, resolution, token);
    return assetUri ? { uri: sourceUri, range: reExport.range } : undefined;
  }

  private async resolveSource(
    importerUri: vscode.Uri,
    source: string,
    resolution: ResolutionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.Uri | undefined> {
    const key = `${importerUri.toString()}\u0000${source}`;
    const cached = resolution.resolvedSources.get(key);
    if (cached) {
      return cached;
    }

    const resolved = this.resolveSourceUncached(importerUri, source, resolution, token);
    resolution.resolvedSources.set(key, resolved);
    return resolved;
  }

  private async resolveSourceUncached(
    importerUri: vscode.Uri,
    source: string,
    resolution: ResolutionContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.Uri | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(importerUri);
    const pathMappings = workspaceFolder
      ? await this.workspacePathMappings(importerUri, workspaceFolder, resolution.pathMappings)
      : [];
    if (token.isCancellationRequested) {
      return undefined;
    }

    const candidates = importSourceBases(
      importerUri.fsPath,
      workspaceFolder?.uri.fsPath,
      source,
      pathMappings,
    ).flatMap((basePath) => moduleFileCandidates(basePath, SOURCE_EXTENSIONS));

    for (const candidate of candidates) {
      if (token.isCancellationRequested) {
        return undefined;
      }

      const uri = vscode.Uri.file(candidate);
      if (await isFile(uri)) {
        return uri;
      }
    }

    return undefined;
  }

  private async workspacePathMappings(
    importerUri: vscode.Uri,
    workspaceFolder: vscode.WorkspaceFolder,
    mappings: Map<string, Promise<PathMapping[] | undefined>>,
  ): Promise<PathMapping[]> {
    const workspacePath = path.resolve(workspaceFolder.uri.fsPath);
    let directory = path.dirname(importerUri.fsPath);

    while (isWithinDirectory(directory, workspacePath)) {
      const configUri = vscode.Uri.file(path.join(directory, 'tsconfig.json'));
      const pathMappings = await this.pathMappingsForConfig(configUri, mappings);
      if (pathMappings) {
        return pathMappings;
      }

      if (path.resolve(directory) === workspacePath) {
        return [];
      }

      directory = path.dirname(directory);
    }

    return [];
  }

  private pathMappingsForConfig(
    configUri: vscode.Uri,
    mappings: Map<string, Promise<PathMapping[] | undefined>>,
  ): Promise<PathMapping[] | undefined> {
    const key = configUri.toString();
    const existing = mappings.get(key);
    if (existing) {
      return existing;
    }

    const loaded = this.readPathMappings(configUri);
    mappings.set(key, loaded);
    return loaded;
  }

  private async readPathMappings(configUri: vscode.Uri): Promise<PathMapping[] | undefined> {
    try {
      await vscode.workspace.fs.stat(configUri);
      return readPathMappings(configUri.fsPath);
    } catch {
      return undefined;
    }
  }

  private readSource(uri: vscode.Uri, resolution: ResolutionContext): Promise<string> {
    const key = uri.toString();
    const cached = resolution.sourceContents.get(key);
    if (cached) {
      return cached;
    }

    const openDocument = vscode.workspace.textDocuments.find((document) => document.uri.toString() === key);
    const source = openDocument
      ? Promise.resolve(openDocument.getText())
      : Promise.resolve(vscode.workspace.fs.readFile(uri)).then((contents) => Buffer.from(contents).toString('utf8'));
    resolution.sourceContents.set(key, source);
    return source;
  }
}

export async function openStaticAssetImport(target: unknown): Promise<void> {
  if (!isStaticAssetImportTarget(target)) {
    return;
  }

  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(target.uri));
  if (target.end > document.getText().length) {
    return;
  }

  await vscode.window.showTextDocument(document, {
    preview: true,
    selection: new vscode.Range(document.positionAt(target.start), document.positionAt(target.end)),
  });
}

function staticAssetImportCommandTarget(uri: vscode.Uri, range: { start: number; end: number }): vscode.Uri {
  const target: StaticAssetImportTarget = { uri: uri.toString(), start: range.start, end: range.end };
  return vscode.Uri.parse(`command:${OPEN_STATIC_ASSET_IMPORT_COMMAND}?${encodeURIComponent(JSON.stringify([target]))}`);
}

function isStaticAssetImportTarget(target: unknown): target is StaticAssetImportTarget {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const candidate = target as Partial<StaticAssetImportTarget>;
  return typeof candidate.uri === 'string' && typeof candidate.start === 'number' && typeof candidate.end === 'number'
    && Number.isInteger(candidate.start) && Number.isInteger(candidate.end)
    && candidate.start >= 0 && candidate.end >= candidate.start;
}

function isWithinDirectory(candidate: string, directory: string): boolean {
  const relative = path.relative(directory, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function isFile(uri: vscode.Uri): Promise<boolean> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return (stat.type & vscode.FileType.File) !== 0;
  } catch {
    return false;
  }
}
