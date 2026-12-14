import axios from 'axios';
import {
  RedditComment,
  RedditPost,
  TranslatedComment,
  TranslatedPost,
  TranslationProgress,
  TranslationSettings
} from '@/domain';
import { parseTranslatedPost, parseTranslatedTitles, simplifyComment } from './translationResponse';

export interface ITranslationStrategy {
  translatePost(
    post: RedditPost,
    comments: RedditComment[],
    onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost>;
  translatePostStream?(
    post: RedditPost,
    comments: RedditComment[],
    onProgress: (progress: TranslationProgress) => void,
    onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost>;
  translateTitles(titles: string[]): Promise<string[]>;
}

const REQUEST_TIMEOUT_MS = 60000;
const STREAM_TIMEOUT_MS = 120000;
const TITLES_TIMEOUT_MS = 30000;

abstract class BaseAITranslationStrategy implements ITranslationStrategy {
  protected abstract readonly baseUrl: string;

  constructor(protected readonly settings: TranslationSettings) {}

  protected buildTranslationPrompt(post: RedditPost, comments: RedditComment[]): string {
    const payload = {
      title: post.title,
      selftext: post.selftext,
      comments: comments.slice(0, 10).map((comment) => simplifyComment(comment, 0, 3))
    };

    return `
    将以下 Reddit 帖子翻译成中文，保持口语化风格。
    只返回 JSON，格式如下：
    {
      "title": "翻译后的标题",
      "selftext": "翻译后的正文",
      "comments": [
        {
          "author": "保留原作者名",
          "body": "翻译后的评论",
          "replies": [...]
        }
      ]
    }

    不用返回 Markdown 代码块标记，直接返回 JSON 字符串。

    原文：
    ${JSON.stringify(payload)}
    `;
  }

  protected buildTitlesPrompt(titles: string[]): string {
    return `
      Translate the following Reddit titles to Chinese (Simplified).
      Return a JSON object with a 'titles' key containing the array of strings.
      Example: { "titles": ["Title 1 CN", "Title 2 CN"] }

      Titles: ${JSON.stringify(titles)}
      `;
  }

  protected abstract buildHeaders(): Record<string, string>;
  protected abstract buildRequestBody(prompt: string): unknown;

  protected abstract extractUsage(responseData: unknown): number | undefined;
  protected abstract extractContent(responseData: unknown): string;

  protected async callAPI(prompt: string, timeout: number): Promise<unknown> {
    const response = await axios.post(this.baseUrl, this.buildRequestBody(prompt), {
      headers: this.buildHeaders(),
      timeout
    });
    return response.data;
  }

  async translatePost(
    post: RedditPost,
    comments: RedditComment[],
    onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost> {
    const data = await this.callAPI(
      this.buildTranslationPrompt(post, comments),
      REQUEST_TIMEOUT_MS
    );
    this.reportUsage(data, onUsage);
    return parseTranslatedPost(this.extractContent(data));
  }

  async translatePostStream(
    post: RedditPost,
    comments: RedditComment[],
    onProgress: (progress: TranslationProgress) => void,
    onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost> {
    const data = await this.callAPI(
      this.buildTranslationPrompt(post, comments),
      STREAM_TIMEOUT_MS
    );
    this.reportUsage(data, onUsage);
    const translated = parseTranslatedPost(this.extractContent(data));

    onProgress({
      translated,
      stage: 'comment',
      commentIndex: translated.comments.length,
      total: translated.comments.length
    });
    return translated;
  }

  async translateTitles(titles: string[]): Promise<string[]> {
    const data = await this.callAPI(this.buildTitlesPrompt(titles), TITLES_TIMEOUT_MS);
    return parseTranslatedTitles(this.extractContent(data));
  }

  private reportUsage(data: unknown, onUsage?: (tokens: number) => void): void {
    const usage = this.extractUsage(data);
    if (onUsage && usage) {
      onUsage(usage);
    }
  }
}

interface OpenAICompatibleOptions {
  baseUrl: string;
  systemPrompt?: string;
}

/**
 * DeepSeek 与 OpenRouter 都使用 OpenAI Chat Completions 结构，差异只在地址和系统提示。
 */
class OpenAICompatibleStrategy extends BaseAITranslationStrategy {
  protected readonly baseUrl: string;
  private readonly options: OpenAICompatibleOptions;

  constructor(settings: TranslationSettings, options: OpenAICompatibleOptions) {
    super(settings);
    this.baseUrl = options.baseUrl;
    this.options = options;
  }

  protected buildHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.settings.apiKey}`
    };
  }

  protected buildRequestBody(prompt: string): unknown {
    const messages = this.options.systemPrompt
      ? [
          { role: 'system', content: this.options.systemPrompt },
          { role: 'user', content: prompt }
        ]
      : [{ role: 'user', content: prompt }];

    return {
      model: this.settings.model,
      messages,
      response_format: { type: 'json_object' }
    };
  }

  protected extractUsage(responseData: unknown): number | undefined {
    if (!isRecord(responseData) || !isRecord(responseData.usage)) {
      return undefined;
    }
    const tokens = responseData.usage.total_tokens;
    return typeof tokens === 'number' ? tokens : undefined;
  }

  protected extractContent(responseData: unknown): string {
    if (!isRecord(responseData) || !Array.isArray(responseData.choices)) {
      return '{}';
    }
    const first = responseData.choices[0];
    if (!isRecord(first) || !isRecord(first.message)) {
      return '{}';
    }
    return typeof first.message.content === 'string' ? first.message.content : '{}';
  }
}

export class DeepSeekStrategy extends OpenAICompatibleStrategy {
  constructor(settings: TranslationSettings) {
    super(settings, {
      baseUrl: 'https://api.deepseek.com/chat/completions',
      systemPrompt: 'You are a helpful assistant. Please output JSON.'
    });
  }
}

export class OpenRouterStrategy extends OpenAICompatibleStrategy {
  constructor(settings: TranslationSettings) {
    super(settings, { baseUrl: 'https://openrouter.ai/api/v1/chat/completions' });
  }
}

/**
 * 机器翻译始终可用；AI 失败时由 Translator 回退到这里。
 */
export class MachineStrategy implements ITranslationStrategy {
  async translatePost(
    post: RedditPost,
    comments: RedditComment[],
    _onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost> {
    const [title, selftext] = await Promise.all([
      this.translateText(post.title),
      this.translateText(post.selftext, 5000)
    ]);

    const translatedComments: TranslatedComment[] = [];
    for (const comment of comments.slice(0, 10)) {
      translatedComments.push({
        author: comment.author,
        body: await this.translateText(comment.body, 3000),
        replies: []
      });
    }

    return {
      title: title || post.title,
      selftext: selftext || post.selftext,
      comments: translatedComments
    };
  }

  async translatePostStream(
    post: RedditPost,
    comments: RedditComment[],
    onProgress: (progress: TranslationProgress) => void,
    _onUsage?: (tokens: number) => void
  ): Promise<TranslatedPost> {
    const result: TranslatedPost = {
      title: post.title,
      selftext: post.selftext,
      comments: comments.slice(0, 10).map((comment) => ({
        author: comment.author,
        body: comment.body,
        replies: []
      }))
    };
    const total = result.comments.length;

    result.title = await this.translateText(post.title);
    onProgress({ translated: { ...result }, stage: 'title' });

    result.selftext = await this.translateText(post.selftext, 5000);
    onProgress({ translated: { ...result }, stage: 'selftext' });

    for (let index = 0; index < result.comments.length; index++) {
      result.comments[index].body = await this.translateText(comments[index].body, 3000);
      onProgress({
        translated: { ...result, comments: [...result.comments] },
        stage: 'comment',
        commentIndex: index,
        total
      });
    }

    return result;
  }

  async translateTitles(titles: string[]): Promise<string[]> {
    return Promise.all(titles.map((title) => this.translateText(title)));
  }

  private async translateText(text: string, maxLength?: number): Promise<string> {
    if (!text || !text.trim()) {
      return '';
    }
    const input = maxLength && text.length > maxLength
      ? `${text.substring(0, maxLength)}...`
      : text;

    try {
      return await this.translateGoogle(input);
    } catch {
      try {
        return await this.translateProxy(input);
      } catch {
        return text;
      }
    }
  }

  private async translateGoogle(text: string): Promise<string> {
    const url = 'https://translate.googleapis.com/translate_a/single'
      + `?client=gtx&sl=auto&tl=zh-CN&dt=t&ie=UTF-8&dj=1&q=${encodeURIComponent(text)}`;
    const response = await axios.get(url, { timeout: 5000 });
    if (!isRecord(response.data) || !Array.isArray(response.data.sentences)) {
      return text;
    }
    return response.data.sentences
      .map((sentence: unknown) => isRecord(sentence) && typeof sentence.trans === 'string' ? sentence.trans : '')
      .join('');
  }

  private async translateProxy(text: string): Promise<string> {
    const query = encodeURIComponent(text.replace(/\r?\n/g, ' '));
    const url = `https://fanyi.sisyphean.top/single?client=gtx&sl=auto&tl=zh_CN&dt=t&q=${query}`;
    const response = await axios.get(url, { timeout: 10000 });
    if (!isRecord(response.data) || typeof response.data.translation !== 'string') {
      return text;
    }
    return response.data.translation;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
