import {
  ITranslationService,
  RedditComment,
  RedditPost,
  TranslatedComment,
  TranslatedPost,
  TranslationProgress,
  TranslationProvider,
  TranslationSettings
} from '@/domain';
import { Logger } from '@/infrastructure/utils/logger';
import { TokenTracker } from '@/infrastructure/utils/tokenTracker';
import {
  DeepSeekStrategy,
  ITranslationStrategy,
  MachineStrategy,
  OpenRouterStrategy
} from './translationStrategies';

export class Translator implements ITranslationService {
  private settings: TranslationSettings;
  private strategy: ITranslationStrategy;
  private readonly machineStrategy = new MachineStrategy();

  constructor(
    settings: TranslationSettings,
    private readonly tokenTracker?: TokenTracker
  ) {
    this.settings = settings;
    this.strategy = this.createStrategy();
  }

  updateConfig(settings: TranslationSettings): void {
    this.settings = settings;
    this.strategy = this.createStrategy();
    Logger.log(`Translator config updated: Strategy=${settings.provider}, Model=${settings.model}`);
  }

  getProviderName(): TranslationProvider {
    return this.settings.provider;
  }

  private createStrategy(): ITranslationStrategy {
    if (this.settings.provider === 'deepseek' && this.settings.apiKey) {
      return new DeepSeekStrategy(this.settings);
    }
    if (this.settings.provider === 'openrouter' && this.settings.apiKey) {
      return new OpenRouterStrategy(this.settings);
    }
    return this.machineStrategy;
  }

  async translatePost(post: RedditPost, comments: RedditComment[]): Promise<TranslatedPost> {
    try {
      return await this.strategy.translatePost(
        post,
        comments,
        (tokens) => this.tokenTracker?.addUsage(tokens)
      );
    } catch (error) {
      Logger.error('Translation strategy failed, switching to machine fallback.', error);
      if (this.strategy !== this.machineStrategy) {
        return this.machineStrategy.translatePost(post, comments);
      }
      throw error;
    }
  }

  async translatePostStream(
    post: RedditPost,
    comments: RedditComment[],
    onProgress: (progress: TranslationProgress) => void
  ): Promise<TranslatedPost> {
    if (this.strategy.translatePostStream) {
      try {
        return await this.strategy.translatePostStream(
          post,
          comments,
          onProgress,
          (tokens) => this.tokenTracker?.addUsage(tokens)
        );
      } catch (error) {
        Logger.error('Stream translation failed, switching to machine fallback.', error);
      }
    }

    return this.machineStrategy.translatePostStream(post, comments, onProgress);
  }

  async translateTitles(titles: string[]): Promise<string[]> {
    try {
      return await this.strategy.translateTitles(titles);
    } catch {
      // 标题失败时静默保留原文，避免列表被错误提示打断
      return this.machineStrategy.translateTitles(titles);
    }
  }

  /**
   * 首次打开文档的占位内容：保持结构与原文，后台翻译完成后再刷新。
   */
  async translatePostFast(
    post: RedditPost,
    comments: RedditComment[]
  ): Promise<TranslatedPost> {
    return {
      title: post.title,
      selftext: post.selftext,
      comments: mapComments(comments)
    };
  }
}

function mapComments(comments: readonly RedditComment[]): TranslatedComment[] {
  return comments.map((comment) => ({
    author: comment.author,
    body: comment.body,
    replies: mapComments(comment.replies ?? [])
  }));
}
