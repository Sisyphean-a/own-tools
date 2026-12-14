import { RedditComment, TranslatedComment, TranslatedPost } from '@/domain';

export interface SimplifiedComment {
  author: string;
  body: string;
  replies?: SimplifiedComment[];
}

/**
 * 控制发送给 AI 的评论规模：只保留前 maxDepth 层。
 */
export function simplifyComment(
  comment: RedditComment,
  depth: number,
  maxDepth: number
): SimplifiedComment | null {
  if (depth >= maxDepth) {
    return null;
  }

  const simplified: SimplifiedComment = {
    author: comment.author,
    body: comment.body
  };
  const replies = (comment.replies ?? [])
    .map((reply) => simplifyComment(reply, depth + 1, maxDepth))
    .filter((reply): reply is SimplifiedComment => reply !== null);

  if (replies.length > 0) {
    simplified.replies = replies;
  }
  return simplified;
}

export function stripCodeFence(content: string): string {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return (fenced?.[1] ?? trimmed).trim();
}

/**
 * 模型输出直接决定文档内容，解析时做结构校验；不符合约定时抛错并触发机器翻译回退。
 */
export function parseTranslatedPost(content: string): TranslatedPost {
  const value = parseJson(content);
  if (!isRecord(value)) {
    throw new Error('翻译结果必须是 JSON 对象');
  }

  const title = requireString(value.title, 'title');
  const selftext = requireString(value.selftext, 'selftext');
  if (!Array.isArray(value.comments)) {
    throw new Error('翻译结果缺少 comments 数组');
  }

  return {
    title,
    selftext,
    comments: value.comments.map(parseComment)
  };
}

export function parseTranslatedTitles(content: string): string[] {
  const value = parseJson(content);
  if (!isRecord(value) || !Array.isArray(value.titles)) {
    return [];
  }
  return value.titles.every((title): title is string => typeof title === 'string')
    ? value.titles
    : [];
}

function parseComment(value: unknown): TranslatedComment {
  if (!isRecord(value)) {
    throw new Error('翻译结果中的评论必须是对象');
  }
  return {
    author: requireString(value.author, 'comment.author'),
    body: requireString(value.body, 'comment.body'),
    replies: Array.isArray(value.replies) ? value.replies.map(parseComment) : []
  };
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(stripCodeFence(content));
  } catch {
    throw new Error('翻译结果不是合法 JSON');
  }
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`翻译结果字段 ${field} 必须是字符串`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
