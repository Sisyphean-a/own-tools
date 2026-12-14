import { TranslationProvider, TranslationSettings } from '@/domain';

export interface TranslationConfigSource {
  translationProvider: TranslationProvider;
  deepseekApiKey: string;
  deepseekModel: string;
  openRouterApiKey: string;
  openRouterModel: string;
}

const PROVIDERS: readonly TranslationProvider[] = ['machine', 'deepseek', 'openrouter'];

export function isTranslationProvider(value: string): value is TranslationProvider {
  return (PROVIDERS as readonly string[]).includes(value);
}

/**
 * 把 provider 与对应的 Key/Model 解析成一份设置，避免激活和配置变更各写一遍分支。
 */
export function resolveTranslationSettings(config: TranslationConfigSource): TranslationSettings {
  switch (config.translationProvider) {
    case 'deepseek':
      return {
        provider: 'deepseek',
        apiKey: config.deepseekApiKey,
        model: config.deepseekModel
      };
    case 'openrouter':
      return {
        provider: 'openrouter',
        apiKey: config.openRouterApiKey,
        model: config.openRouterModel
      };
    default:
      return { provider: 'machine', apiKey: '', model: '' };
  }
}
