import * as vscode from 'vscode';
import { ReverseDefinitionProvider, type UsagePeekSettings } from './providers/reverseDefinitionProvider';
import {
  OPEN_STATIC_ASSET_IMPORT_COMMAND,
  openStaticAssetImport,
  StaticAssetLinkProvider,
} from './providers/staticAssetLinkProvider';
import { ComponentSearchService } from './services/componentSearchService';
import { ReferenceService } from './services/referenceService';
import { VueFileCache } from './services/vueFileCache';
import { Logger } from './utils/logger';
import { registerSafeCommands } from './utils/safeCommands';

const SELECTOR: vscode.DocumentSelector = [
  { language: 'typescript', scheme: 'file' },
  { language: 'typescriptreact', scheme: 'file' },
  { language: 'vue', scheme: 'file' },
];

function settings(): UsagePeekSettings & { cacheEnabled: boolean } {
  const configuration = vscode.workspace.getConfiguration('usagePeek');
  return {
    enabled: configuration.get<boolean>('enabled', true),
    vueEnabled: configuration.get<boolean>('vue.enabled', true),
    functionsEnabled: configuration.get<boolean>('functions.enabled', true),
    componentsEnabled: configuration.get<boolean>('components.enabled', true),
    emitsEnabled: configuration.get<boolean>('emits.enabled', true),
    excludeDeclaration: configuration.get<boolean>('excludeDeclaration', true),
    excludeImports: configuration.get<boolean>('excludeImports', true),
    singleResultBehavior: configuration.get<'goto' | 'peek'>('singleResultBehavior', 'goto'),
    showStatusMessage: configuration.get<boolean>('showStatusMessage', true),
    cacheEnabled: configuration.get<boolean>('cache.enabled', true),
  };
}

export function activate(context: vscode.ExtensionContext): void {
  const logger = new Logger();
  const cache = new VueFileCache(() => settings().cacheEnabled);
  const componentSearch = new ComponentSearchService(cache, logger, () => settings().cacheEnabled);
  const referenceService = new ReferenceService();
  const provider = new ReverseDefinitionProvider(referenceService, componentSearch, logger, settings);
  const staticAssetLinks = new StaticAssetLinkProvider(() => settings().enabled);

  const warmupComponentIndex = (): void => {
    const editor = vscode.window.activeTextEditor;
    const currentSettings = settings();
    if (editor?.document.languageId === 'vue' && currentSettings.enabled && currentSettings.vueEnabled
      && (currentSettings.componentsEnabled || currentSettings.emitsEnabled)) {
      void componentSearch.warmup();
    }
  };

  context.subscriptions.push(
    logger,
    cache,
    componentSearch,
    referenceService,
    vscode.window.onDidChangeActiveTextEditor(warmupComponentIndex),
    vscode.languages.registerDefinitionProvider(SELECTOR, provider),
    vscode.languages.registerDocumentLinkProvider(SELECTOR, staticAssetLinks),
    vscode.commands.registerCommand(OPEN_STATIC_ASSET_IMPORT_COMMAND, openStaticAssetImport),
    ...registerSafeCommands(vscode.commands, logger, {
      showUsages: () => showUsages(provider, logger),
      showComponentUsages: () => showComponentUsages(componentSearch, logger),
      showEmitListeners: () => showEmitListeners(provider, logger),
      clearCache: async () => {
        cache.clear();
        componentSearch.clear();
        logger.info('Vue file cache and workspace index cleared.');
        void vscode.window.setStatusBarMessage('Usage Peek: 缓存已清除', 3000);
      },
      openLogs: async () => logger.show(),
    }),
  );

  warmupComponentIndex();
  logger.info('Usage Peek activated.');
}

async function showUsages(provider: ReverseDefinitionProvider, logger: Logger): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return;
  }

  const locations = await provider.findUsages(editor.document, editor.selection.active);
  await presentLocations(editor, locations, logger);
}

async function showComponentUsages(service: ComponentSearchService, logger: Logger): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const currentSettings = settings();
  if (!editor || editor.document.languageId !== 'vue' || !currentSettings.enabled
    || !currentSettings.vueEnabled || !currentSettings.componentsEnabled) {
    return;
  }

  const locations = await service.findComponentUsages(editor.document.uri);
  await presentLocations(editor, locations, logger);
}

async function showEmitListeners(provider: ReverseDefinitionProvider, logger: Logger): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return;
  }

  const locations = await provider.findUsages(editor.document, editor.selection.active);
  await presentLocations(editor, locations, logger);
}

async function presentLocations(
  editor: vscode.TextEditor,
  locations: vscode.Location[] | undefined,
  logger: Logger,
): Promise<void> {
  if (!locations?.length) {
    logger.info('No usages found.');
    if (settings().showStatusMessage) {
      void vscode.window.setStatusBarMessage('Usage Peek: 未找到使用位置', 3500);
    }
    return;
  }

  const currentSettings = settings();
  if (locations.length === 1 && currentSettings.singleResultBehavior === 'goto') {
    await vscode.window.showTextDocument(locations[0].uri, { selection: locations[0].range, preview: true });
    return;
  }

  await vscode.commands.executeCommand(
    'editor.action.showReferences',
    editor.document.uri,
    editor.selection.active,
    locations,
  );
}

export function deactivate(): void {}
