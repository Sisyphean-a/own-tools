import { RedditComment, RedditPost } from '@/domain';

interface RawPostData {
  id: string;
  title: string;
  selftext: string;
  author: string;
  score: number;
  created_utc: number;
  num_comments: number;
}

/**
 * Reddit JSON 是外部输入，解析时校验必需字段；结构不符时抛错，由调用方展示或回退。
 */
export function parseSubredditListing(payload: unknown): {
  posts: RedditPost[];
  after: string | null;
} {
  const data = readListingData(payload);
  if (!Array.isArray(data.children)) {
    throw new Error('Reddit 列表响应缺少 children');
  }

  return {
    posts: data.children
      .map(readChild)
      .filter((child) => child.kind === 't3')
      .map((child) => parsePost(child.data)),
    after: typeof data.after === 'string' ? data.after : null
  };
}

export function parsePostListing(payload: unknown): {
  post: RedditPost;
  comments: RedditComment[];
} {
  if (!Array.isArray(payload) || payload.length < 2) {
    throw new Error('Reddit 帖子响应结构无效');
  }

  const postListing = readListingData(payload[0]);
  const commentListing = readListingData(payload[1]);
  if (!Array.isArray(postListing.children) || !Array.isArray(commentListing.children)) {
    throw new Error('Reddit 帖子响应缺少 children');
  }

  const postChild = postListing.children.map(readChild).find((child) => child.kind === 't3');
  if (!postChild) {
    throw new Error('Reddit 帖子响应缺少正文');
  }

  return {
    post: parsePost(postChild.data),
    comments: parseComments(commentListing.children)
  };
}

export function parseAccountName(payload: unknown): string | null {
  if (!isRecord(payload) || typeof payload.name !== 'string') {
    return null;
  }
  return payload.name;
}

function parseComments(children: unknown): RedditComment[] {
  if (!Array.isArray(children)) {
    return [];
  }

  return children
    .map(readChild)
    .filter((child) => child.kind === 't1')
    .map((child) => {
      const data = requireRecord(child.data, '评论');
      return {
        id: requireString(data.id, '评论 id'),
        author: requireString(data.author, '评论作者'),
        body: requireString(data.body, '评论正文'),
        score: requireNumber(data.score, '评论评分'),
        replies: readReplies(data.replies)
      };
    });
}

function readReplies(value: unknown): RedditComment[] {
  if (!isRecord(value) || !isRecord(value.data)) {
    return [];
  }
  return parseComments(value.data.children);
}

function parsePost(value: unknown): RedditPost {
  const data = requireRecord(value, '帖子') as unknown as RawPostData;
  return {
    id: requireString(data.id, '帖子 id'),
    title: requireString(data.title, '帖子标题'),
    selftext: requireString(data.selftext, '帖子正文'),
    author: requireString(data.author, '帖子作者'),
    score: requireNumber(data.score, '帖子评分'),
    created_utc: requireNumber(data.created_utc, '帖子时间'),
    num_comments: requireNumber(data.num_comments, '帖子评论数')
  };
}

function readListingData(payload: unknown): Record<string, unknown> & {
  children?: unknown;
  after?: unknown;
} {
  const root = requireRecord(payload, 'Reddit 响应');
  return requireRecord(root.data, 'Reddit 列表') as Record<string, unknown> & {
    children?: unknown;
    after?: unknown;
  };
}

function readChild(value: unknown): { kind: string; data: unknown } {
  const child = requireRecord(value, 'Reddit 子项');
  return {
    kind: requireString(child.kind, 'Reddit 子项类型'),
    data: child.data
  };
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${label}结构无效`);
  }
  return value;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label}必须是字符串`);
  }
  return value;
}

function requireNumber(value: unknown, label: string): number {
  if (typeof value !== 'number') {
    throw new Error(`${label}必须是数字`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
