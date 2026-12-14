import * as vscode from 'vscode';
import axios from 'axios';
import { AuthServer } from './authServer';
import { Logger } from '@/infrastructure/utils/logger';
import { getConfig } from '@/infrastructure/utils/config';

type SessionState = 'authenticated' | 'anonymous' | 'reauth_required';

interface LoginOptions {
  interactive?: boolean;
}

export class OAuthManager {
  private static readonly KEY_REFRESH_TOKEN = 'reddit_refresh_token';
  private static readonly TOKEN_ENDPOINT = 'https://www.reddit.com/api/v1/access_token';
  private static readonly USER_AGENT = 'vscode-reddit-edition/0.1.0';
  private static readonly REQUEST_TIMEOUT_MS = 10000;
  private static readonly AUTH_TIMEOUT_MS = 180000;
  private static readonly RETRY_TIMES = 1;

  private accessToken: string | null = null;
  private tokenExpiry: number = 0;

  constructor(private context: vscode.ExtensionContext) {}

  async ensureSession(): Promise<SessionState> {
    const config = getConfig();
    if (config.auth.forceAnonymous) {
      return 'anonymous';
    }

    const token = await this.getAccessToken();
    return token ? 'authenticated' : 'reauth_required';
  }

  getAccessTokenExpiry(): number {
    return this.tokenExpiry;
  }

  async login(options?: LoginOptions): Promise<void> {
    const interactive = options?.interactive ?? true;
    const config = getConfig();
    const clientId = config.auth.clientId;
    const redirectUri = config.auth.redirectUri;

    if (!clientId) {
      if (interactive) {
        const action = await vscode.window.showErrorMessage(
          '未配置 Reddit Client ID。请先在设置中填写 logViewer.auth.clientId。',
          '打开设置'
        );
        if (action === '打开设置') {
          await vscode.commands.executeCommand(
            'workbench.action.openSettings',
            'logViewer.auth.clientId'
          );
        }
      }
      throw new Error('Missing Reddit Client ID');
    }

    const state = Math.random().toString(36).substring(7);
    const scope = 'read identity mysubreddits';
    const authUrl = `https://www.reddit.com/api/v1/authorize?client_id=${clientId}&response_type=code&state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}&duration=permanent&scope=${scope}`;

    const isLocalhost = redirectUri.startsWith('http://localhost') || redirectUri.startsWith('http://127.0.0.1');

    try {
      let code = '';

      if (isLocalhost) {
        try {
          code = await this.requestCodeWithLocalCallback(authUrl, state);
        } catch (error) {
          Logger.error('Local callback flow failed, falling back to manual input', error);
          vscode.window.showWarningMessage('本地回调失败，已切换为手动粘贴授权码。');
          code = await this.requestCodeManually(authUrl, state, false);
        }
      } else {
        code = await this.requestCodeManually(authUrl, state, true);
      }

      await this.exchangeToken(code, clientId, redirectUri);
      const username = await this.validateSession();

      const expiresAt = this.tokenExpiry
        ? new Date(this.tokenExpiry).toLocaleString()
        : undefined;
      const message = expiresAt
        ? `Reddit 登录成功，欢迎 ${username}。访问令牌有效至 ${expiresAt}`
        : `Reddit 登录成功，欢迎 ${username}`;
      vscode.window.showInformationMessage(message);
    } catch (error) {
      Logger.error('Login failed', error);
      if (interactive) {
        const message = error instanceof Error ? error.message : String(error);
        vscode.window.showErrorMessage(`登录失败: ${message}`);
      }
      throw error;
    }
  }

  async getAccessToken(): Promise<string | null> {
    if (this.accessToken && Date.now() < this.tokenExpiry) {
      return this.accessToken;
    }

    // Try refresh
    const refreshToken = await this.context.secrets.get(OAuthManager.KEY_REFRESH_TOKEN);
    if (refreshToken) {
        try {
            await this.refreshToken(refreshToken);
            return this.accessToken;
        } catch (e) {
            Logger.error('Failed to refresh token', e);
            await this.context.secrets.delete(OAuthManager.KEY_REFRESH_TOKEN);
            return null;
        }
    }

    return null;
  }

  private async requestCodeWithLocalCallback(authUrl: string, expectedState: string): Promise<string> {
    const authServer = new AuthServer();
    try {
      const callbackPromise = authServer.start();
      await vscode.env.openExternal(vscode.Uri.parse(authUrl));

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('等待授权回调超时，请重试。')), OAuthManager.AUTH_TIMEOUT_MS);
      });

      const callbackResult = await Promise.race([callbackPromise, timeoutPromise]);

      if (callbackResult.error) {
        throw new Error(callbackResult.error);
      }

      if (!callbackResult.code) {
        throw new Error('授权回调缺少 code 参数。');
      }

      if (!callbackResult.state || callbackResult.state !== expectedState) {
        throw new Error('授权 state 校验失败，请重新登录。');
      }

      return this.normalizeCode(callbackResult.code);
    } finally {
      authServer.stop();
    }
  }

  private async requestCodeManually(authUrl: string, expectedState: string, reopenBrowser: boolean): Promise<string> {
    if (reopenBrowser) {
      await vscode.env.openExternal(vscode.Uri.parse(authUrl));
    }

    const input = await vscode.window.showInputBox({
      prompt: '请粘贴授权后的完整回调链接（或直接粘贴 code）',
      placeHolder: '示例: http://localhost:54321/callback?state=...&code=...',
      ignoreFocusOut: true,
      validateInput: (value) => value ? null : '内容不能为空'
    });

    if (!input) {
      throw new Error('用户取消了登录');
    }

    const parsed = this.parseManualInput(input);
    if (!parsed.code) {
      throw new Error('无法从输入中提取授权 code。');
    }

    if (parsed.state && parsed.state !== expectedState) {
      throw new Error('授权 state 校验失败，请重新登录。');
    }

    return this.normalizeCode(parsed.code);
  }

  private parseManualInput(input: string): { code?: string; state?: string } {
    const trimmed = input.trim();
    const codeMatch = trimmed.match(/(?:^|[?&#])code=([^&#]+)/);
    const stateMatch = trimmed.match(/(?:^|[?&#])state=([^&#]+)/);

    const code = codeMatch?.[1] ? decodeURIComponent(codeMatch[1]) : undefined;
    const state = stateMatch?.[1] ? decodeURIComponent(stateMatch[1]) : undefined;

    if (code) {
      return { code, state };
    }

    return { code: trimmed };
  }

  private normalizeCode(code: string): string {
    let normalizedCode = code.trim();
    if (normalizedCode.endsWith('#_')) {
      normalizedCode = normalizedCode.slice(0, -2);
    }
    return normalizedCode;
  }

  private async exchangeToken(code: string, clientId: string, redirectUri: string) {
    const params = new URLSearchParams();
    params.append('grant_type', 'authorization_code');
    params.append('code', code);
    params.append('redirect_uri', redirectUri);

    const response = await this.requestToken(params, clientId);
    await this.handleTokenResponse(response.data);
  }

  private async validateSession(): Promise<string> {
    if (!this.accessToken) {
      throw new Error('No access token available for validation');
    }

    try {
      const response = await axios.get('https://oauth.reddit.com/api/v1/me', {
        headers: {
          'Authorization': `Bearer ${this.accessToken}`,
          'User-Agent': OAuthManager.USER_AGENT
        },
        timeout: OAuthManager.REQUEST_TIMEOUT_MS
      });
      return response.data.name;
    } catch (error) {
      Logger.error('Session validation failed', error);
      throw new Error('Token 验证失败，无法获取用户信息。请检查授权范围或网络连接。');
    }
  }

  private async refreshToken(refreshToken: string) {
    const config = getConfig();
    const clientId = config.auth.clientId;

    if (!clientId) {
        throw new Error('No Client ID configured');
    }

    const params = new URLSearchParams();
    params.append('grant_type', 'refresh_token');
    params.append('refresh_token', refreshToken);

    const response = await this.requestToken(params, clientId);
    await this.handleTokenResponse(response.data);
  }

  private async requestToken(params: URLSearchParams, clientId: string) {
    let lastError: unknown;

    for (let attempt = 0; attempt <= OAuthManager.RETRY_TIMES; attempt++) {
      try {
        return await axios.post(OAuthManager.TOKEN_ENDPOINT, params.toString(), {
          headers: {
            'Authorization': `Basic ${Buffer.from(clientId + ':').toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': OAuthManager.USER_AGENT
          },
          timeout: OAuthManager.REQUEST_TIMEOUT_MS
        });
      } catch (error) {
        lastError = error;
        if (!this.shouldRetry(error) || attempt === OAuthManager.RETRY_TIMES) {
          throw error;
        }
      }
    }

    throw lastError;
  }

  private shouldRetry(error: unknown): boolean {
    if (!axios.isAxiosError(error)) {
      return false;
    }

    const status = error.response?.status;
    if (status && status >= 400 && status < 500) {
      return false;
    }

    return true;
  }

  private async handleTokenResponse(data: unknown): Promise<void> {
    if (typeof data !== 'object' || data === null || !('access_token' in data)) {
      throw new Error('令牌响应缺少 access_token');
    }

    const payload = data as Record<string, unknown>;
    const accessToken = payload.access_token;
    if (typeof accessToken !== 'string') {
      throw new Error('令牌响应中的 access_token 必须是字符串');
    }

    const expiresIn = typeof payload.expires_in === 'number' ? payload.expires_in : 3600;
    this.accessToken = accessToken;
    this.tokenExpiry = Date.now() + expiresIn * 1000 - 60000; // Buffer 1 min

    if (typeof payload.refresh_token === 'string') {
      await this.context.secrets.store(OAuthManager.KEY_REFRESH_TOKEN, payload.refresh_token);
    }
  }

  async logout() {
    this.accessToken = null;
    this.tokenExpiry = 0;
    await this.context.secrets.delete(OAuthManager.KEY_REFRESH_TOKEN);
    vscode.window.showInformationMessage('已退出登录');
  }
}
