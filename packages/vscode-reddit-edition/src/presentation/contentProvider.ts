import * as vscode from 'vscode';
import {
  IRedditClient,
  ITranslationService,
  RedditComment,
  RedditPost,
  TranslatedPost
} from '@/domain';
import { CacheManager } from '@/infrastructure/utils/cache';
import { Logger } from '@/infrastructure/utils/logger';
import { LogPresenter } from './logPresenter';
import { parseLogUri, translationCacheKey } from './logUri';

export class LogContentProvider implements vscode.TextDocumentContentProvider {
  private readonly changeEmitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.changeEmitter.event;
  private readonly backgroundTranslations = new Map<string, Promise<void>>();

  constructor(
    private readonly client: IRedditClient,
    private readonly translator: ITranslationService,
    private readonly cache: CacheManager,
    private readonly presenter: LogPresenter
  ) {}

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const target = parseLogUri(uri);
    if (!target) {
      return '无效的日志路径。';
    }

    const cacheKey = translationCacheKey(target.postId);
    const cached = await this.cache.get<string>(cacheKey);
    if (cached) {
      return cached;
    }

    try {
      const { post, comments } = await this.client.fetchPost(target.subreddit, target.postId);
      this.scheduleBackgroundTranslation(uri, post, comments);
      const placeholder = await this.translator.translatePostFast(post, comments);
      return this.presenter.render(post, placeholder, `${this.translator.getProviderName()} (Fast)`);
    } catch (error) {
      Logger.error(`Failed to load post ${target.postId}`, error);
      return `[ERROR] 0x0001 数据解码失败 | 时间戳: ${Date.now()}\n`
        + '[TRACE] 模块: ContentDecoder | 状态: FAILED\n'
        + `[DETAILS] ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  update(uri: vscode.Uri): void {
    this.changeEmitter.fire(uri);
  }

  updateConfig(wordWrapWidth: number): void {
    this.presenter.updateConfig(wordWrapWidth);
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }

  private scheduleBackgroundTranslation(
    uri: vscode.Uri,
    post: RedditPost,
    comments: RedditComment[]
  ): void {
    const cacheKey = translationCacheKey(post.id);
    if (this.backgroundTranslations.has(cacheKey)) {
      return;
    }

    const task = this.translateInBackground(uri, post, comments, cacheKey)
      .finally(() => {
        this.backgroundTranslations.delete(cacheKey);
      });
    this.backgroundTranslations.set(cacheKey, task);
  }

  private async translateInBackground(
    uri: vscode.Uri,
    post: RedditPost,
    comments: RedditComment[],
    cacheKey: string
  ): Promise<void> {
    try {
      let lastRendered = '';
      const translated = await this.translator.translatePostStream(
        post,
        comments,
        (progress) => {
          lastRendered = this.renderAndFire(uri, post, progress.translated);
        }
      );

      const content = this.presenter.render(post, translated, this.translator.getProviderName());
      await this.cache.set(cacheKey, content);
      if (content !== lastRendered) {
        this.changeEmitter.fire(uri);
      }
    } catch (error) {
      Logger.error(`Background translation failed for ${post.id}`, error);
    }
  }

  private renderAndFire(uri: vscode.Uri, post: RedditPost, translated: TranslatedPost): string {
    const content = this.presenter.render(post, translated, this.translator.getProviderName());
    this.changeEmitter.fire(uri);
    return content;
  }
}
