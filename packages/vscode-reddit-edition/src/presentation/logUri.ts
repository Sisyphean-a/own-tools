import type { Uri } from 'vscode';

export interface LogUriTarget {
  subreddit: string;
  postId: string;
}

const SUBREDDIT_PATTERN = /^[A-Za-z0-9_]{1,100}$/;
const POST_ID_PATTERN = /^[A-Za-z0-9]{1,32}$/;

/**
 * 虚拟文档固定为 stealth-log:/r/<subreddit>/<postId>.log，严格校验后再拼 Reddit 请求地址。
 */
export function parseLogUri(uri: Uri): LogUriTarget | null {
  const parts = uri.path.split('/');
  if (parts.length !== 4 || parts[1] !== 'r') {
    return null;
  }

  const subreddit = parts[2];
  const filename = parts[3];
  if (!/\.log$/i.test(filename)) {
    return null;
  }
  const postId = filename.replace(/\.log$/i, '');
  if (!SUBREDDIT_PATTERN.test(subreddit) || !POST_ID_PATTERN.test(postId)) {
    return null;
  }
  return { subreddit, postId };
}

export function translationCacheKey(postId: string): string {
  return `trans:${postId}`;
}
