import * as vscode from 'vscode';
import { TranslationProvider } from '@/domain';
import { isTranslationProvider } from '../translation/settings';

export interface Config {
  subreddits: string[];
  deepseekApiKey: string;
  deepseekModel: string;
  openRouterApiKey: string;
  openRouterModel: string;
  translationProvider: TranslationProvider;
  cacheDuration: number; // 分钟
  wordWrapWidth: number;
  auth: {
    clientId: string;
    redirectUri: string;
    forceAnonymous: boolean;
    autoRestoreSession: boolean;
  };
}

export function getConfig(): Config {
  const config = vscode.workspace.getConfiguration('logViewer');
  const legacyAnonymous = config.get<boolean | undefined>('auth.anonymous');
  const provider = config.get<string>('translationProvider', 'machine');

  return {
    subreddits: config.get<string[]>('subreddits', ['programming']),
    deepseekApiKey: config.get<string>('deepseekApiKey', ''),
    deepseekModel: config.get<string>('deepseekModel', 'deepseek-chat'),
    openRouterApiKey: config.get<string>('openRouterApiKey', ''),
    openRouterModel: config.get<string>('openRouterModel', 'qwen/qwen-2.5-7b-instruct'),
    translationProvider: isTranslationProvider(provider) ? provider : 'machine',
    cacheDuration: config.get<number>('cacheDuration', 30),
    wordWrapWidth: config.get<number>('wordWrapWidth', 80),
    auth: {
      clientId: config.get<string>('auth.clientId', ''),
      redirectUri: config.get<string>('auth.redirectUri', 'http://localhost:54321/callback'),
      forceAnonymous: config.get<boolean>('auth.forceAnonymous', legacyAnonymous ?? false),
      autoRestoreSession: config.get<boolean>('auth.autoRestoreSession', true)
    }
  };
}
