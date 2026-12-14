import axios from 'axios';
import { IRedditClient, RedditComment, RedditPost } from '@/domain';
import { OAuthManager } from '@/infrastructure/auth/oauthManager';
import { RateLimiter } from '@/infrastructure/utils/rateLimiter';
import { parseAccountName, parsePostListing, parseSubredditListing } from './redditResponse';

export class RedditClient implements IRedditClient {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly oauthManager?: OAuthManager,
    private forceAnonymous = false
  ) {}

  setAnonymousMode(enabled: boolean): void {
    this.forceAnonymous = enabled;
  }

  async isAnonymousMode(): Promise<boolean> {
    return this.forceAnonymous;
  }

  private async getBaseUrl(): Promise<string> {
    if (this.forceAnonymous) {
      return 'https://www.reddit.com';
    }
    const token = await this.oauthManager?.getAccessToken();
    return token ? 'https://oauth.reddit.com' : 'https://www.reddit.com';
  }

  private async getHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'User-Agent': 'vscode-reddit-edition/0.1.0'
    };

    if (!this.forceAnonymous) {
      const token = await this.oauthManager?.getAccessToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  }

  async fetchSubreddit(subreddit: string, after?: string): Promise<{
    posts: RedditPost[];
    after: string | null;
  }> {
    await this.limiter.acquire();
    const baseUrl = await this.getBaseUrl();
    const query = after ? `?limit=25&after=${encodeURIComponent(after)}` : '?limit=25';
    const url = `${baseUrl}/r/${encodeURIComponent(subreddit)}/hot.json${query}`;
    const response = await axios.get(url, { headers: await this.getHeaders() });
    return parseSubredditListing(response.data);
  }

  async fetchPost(subreddit: string, postId: string): Promise<{
    post: RedditPost;
    comments: RedditComment[];
  }> {
    await this.limiter.acquire();
    const baseUrl = await this.getBaseUrl();
    const url = `${baseUrl}/r/${encodeURIComponent(subreddit)}/comments/${encodeURIComponent(postId)}.json`;
    const response = await axios.get(url, { headers: await this.getHeaders() });
    return parsePostListing(response.data);
  }

  async checkAuth(): Promise<string | null> {
    await this.limiter.acquire();
    const baseUrl = await this.getBaseUrl();
    try {
      const response = await axios.get(`${baseUrl}/api/v1/me`, {
        headers: await this.getHeaders()
      });
      return parseAccountName(response.data);
    } catch {
      // 401/403 表示当前没有有效会话
      return null;
    }
  }
}
