import * as vscode from 'vscode';
import { Config, getConfig } from '@/infrastructure/utils/config';
import { resolveTranslationSettings } from '@/infrastructure/translation/settings';
import { RateLimiter } from '@/infrastructure/utils/rateLimiter';
import { CacheManager } from '@/infrastructure/utils/cache';
import { RedditClient } from '@/infrastructure/reddit/redditClient';
import { Translator } from '@/infrastructure/translation/translator';
import { RedditTreeProvider } from '@/presentation/treeProvider';
import { LogContentProvider } from '@/presentation/contentProvider';
import { Logger } from '@/infrastructure/utils/logger';
import { OAuthManager } from '@/infrastructure/auth/oauthManager';
import { LogPresenter } from '@/presentation/logPresenter';
import { AccountProvider } from '@/presentation/accountProvider';
import { TokenTracker } from '@/infrastructure/utils/tokenTracker';
import { parseLogUri, translationCacheKey } from '@/presentation/logUri';

export function activate(context: vscode.ExtensionContext): void {
  Logger.initialize(context, 'Log Viewer Debug');
  Logger.log('Extension "log-viewer" is activating...');

  let config = getConfig();
  warnAboutLegacyConfig();
  const tokenTracker = new TokenTracker();
  const limiter = new RateLimiter();
  const oauthManager = new OAuthManager(context);
  const cache = new CacheManager(context.globalState, config.cacheDuration);
  const client = new RedditClient(limiter, oauthManager, config.auth.forceAnonymous);
  const translator = new Translator(resolveTranslationSettings(config), tokenTracker);
  const logPresenter = new LogPresenter(config.wordWrapWidth);
  const treeProvider = new RedditTreeProvider(client, translator, config);
  const contentProvider = new LogContentProvider(client, translator, cache, logPresenter);
  const accountProvider = new AccountProvider(client, tokenTracker);

  warnAboutMissingApiKey(config);

  context.subscriptions.push(
    treeProvider,
    contentProvider,
    accountProvider,
    vscode.window.registerTreeDataProvider('logViewer', treeProvider),
    vscode.window.registerTreeDataProvider('reddit-account', accountProvider),
    vscode.workspace.registerTextDocumentContentProvider('stealth-log', contentProvider)
  );

  if (config.auth.autoRestoreSession) {
    oauthManager.ensureSession().catch((error) => {
      Logger.error('Failed to restore session on activation', error);
    });
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('logViewer.refresh', async (arg: unknown) => {
      if (arg instanceof vscode.Uri && arg.scheme === 'stealth-log') {
        const target = parseLogUri(arg);
        if (target) {
          await cache.delete(translationCacheKey(target.postId));
        }
        contentProvider.update(arg);
        return;
      }
      treeProvider.refresh(readSubredditName(arg));
    }),
    vscode.commands.registerCommand('logViewer.refreshAll', () => treeProvider.refresh()),
    vscode.commands.registerCommand('logViewer.clearCache', async () => {
      const count = await cache.clear();
      void vscode.window.showInformationMessage(`Reddit Log Viewer: 已清除 ${count} 个缓存项`);
    }),
    vscode.commands.registerCommand('logViewer.loadMorePosts', async (node: unknown) => {
      const subreddit = readSubredditName(node);
      if (subreddit) {
        await treeProvider.loadMorePosts(subreddit);
      }
    }),
    vscode.commands.registerCommand('logViewer.openSettings', () => {
      void vscode.commands.executeCommand('workbench.action.openSettings', 'logViewer');
    }),
    vscode.commands.registerCommand('logViewer.login', async () => {
      try {
        await oauthManager.login({ interactive: true });
        accountProvider.refresh();
        treeProvider.refresh();
      } catch (error) {
        Logger.error('Login command failed', error);
      }
    }),
    vscode.commands.registerCommand('logViewer.logout', async () => {
      await oauthManager.logout();
      accountProvider.refresh();
      treeProvider.refresh();
    }),
    vscode.commands.registerCommand('logViewer.toggleAnonymous', async () => {
      const enabled = !getConfig().auth.forceAnonymous;
      await vscode.workspace
        .getConfiguration('logViewer')
        .update('auth.forceAnonymous', enabled, true);
      client.setAnonymousMode(enabled);
      accountProvider.refresh();
      treeProvider.refresh();
      void vscode.window.showInformationMessage(
        enabled ? '已开启强制匿名模式' : '已关闭强制匿名模式'
      );
    }),
    vscode.commands.registerCommand('logViewer.refreshAccount', () => accountProvider.refresh()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('logViewer')) {
        return;
      }

      const previousConfig = config;
      const previousSettings = resolveTranslationSettings(previousConfig);
      config = getConfig();
      const nextSettings = resolveTranslationSettings(config);
      translator.updateConfig(nextSettings);
      treeProvider.updateConfig(config);
      contentProvider.updateConfig(config.wordWrapWidth);
      cache.updateDuration(config.cacheDuration);
      if (
        previousSettings.provider !== nextSettings.provider
        || previousSettings.apiKey !== nextSettings.apiKey
      ) {
        warnAboutMissingApiKey(config);
      }

      if (config.auth.forceAnonymous !== previousConfig.auth.forceAnonymous) {
        client.setAnonymousMode(config.auth.forceAnonymous);
        accountProvider.refresh();
        treeProvider.refresh();
      }

      if (
        config.auth.autoRestoreSession
        && !previousConfig.auth.autoRestoreSession
      ) {
        oauthManager.ensureSession().catch((error) => {
          Logger.error('Failed to restore session after config update', error);
        });
      }
    })
  );

  Logger.log('Extension activated successfully.');
}

export function deactivate(): void {
  Logger.log('Extension deactivated.');
}

function warnAboutLegacyConfig(): void {
  const workspaceConfig = vscode.workspace.getConfiguration('logViewer');
  if (workspaceConfig.inspect<boolean>('auth.anonymous')?.globalValue !== undefined) {
    void vscode.window.showWarningMessage(
      '配置项 logViewer.auth.anonymous 已废弃，请改用 logViewer.auth.forceAnonymous。'
    );
  }
}

function warnAboutMissingApiKey(config: Config): void {
  const settings = resolveTranslationSettings(config);
  if (settings.provider !== 'machine' && !settings.apiKey) {
    Logger.error(`${settings.provider} API Key is not configured.`);
    void vscode.window.showWarningMessage(
      `未配置 ${settings.provider} API Key，翻译将回退到机器翻译。`
    );
  }
}

function readSubredditName(value: unknown): string | undefined {
  if (typeof value === 'object' && value !== null) {
    const candidate = value as { name?: unknown; subreddit?: unknown };
    if (typeof candidate.name === 'string') {
      return candidate.name;
    }
    if (typeof candidate.subreddit === 'string') {
      return candidate.subreddit;
    }
  }
  return undefined;
}
