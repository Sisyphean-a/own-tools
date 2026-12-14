import { FilePreview, KeywordMatch, PreviewSnippet } from '../types';
import { escapeRegExp } from './matcher';

const CONTEXT_LINES = 2;
const MAX_SNIPPETS = 5;

export function buildFilePreview(
  lines: readonly string[],
  matches: readonly KeywordMatch[],
  keywords: readonly string[],
  caseSensitive: boolean
): FilePreview {
  const matchedLines = new Set<number>();
  for (const match of matches) {
    for (const position of match.positions) {
      matchedLines.add(position.line);
    }
  }

  const groups = buildSnippetGroups(Array.from(matchedLines).sort((a, b) => a - b), lines.length);
  const snippets: PreviewSnippet[] = groups.map((group) => {
    const content = lines.slice(group.start, group.end + 1).join('\n');
    return {
      startLine: group.start + 1,
      endLine: group.end + 1,
      content,
      highlightedContent: highlightContent(content, keywords, caseSensitive),
      matchedKeywords: collectMatchedKeywords(matches, group.start + 1, group.end + 1)
    };
  });

  return {
    snippets,
    totalLines: lines.length,
    encoding: 'utf8'
  };
}

function buildSnippetGroups(
  matchedLines: readonly number[],
  totalLines: number
): Array<{ start: number; end: number }> {
  const groups: Array<{ start: number; end: number }> = [];

  for (const matchedLine of matchedLines) {
    // matchedLine 为 1 基行号，转为 0 基索引
    const start = Math.max(0, matchedLine - 1 - CONTEXT_LINES);
    const end = Math.min(totalLines - 1, matchedLine - 1 + CONTEXT_LINES);
    const current = groups[groups.length - 1];

    if (current && start <= current.end + 1) {
      current.end = Math.max(current.end, end);
      continue;
    }

    groups.push({ start, end });
    if (groups.length >= MAX_SNIPPETS) {
      break;
    }
  }

  return groups;
}

/**
 * 先按原文定位关键词，再逐段转义并包裹 <mark>，避免文件内容直接进入 Webview HTML。
 */
export function highlightContent(
  content: string,
  keywords: readonly string[],
  caseSensitive: boolean
): string {
  const uniqueKeywords = Array.from(new Set(keywords.filter((keyword) => keyword.length > 0)))
    .sort((left, right) => right.length - left.length);

  if (uniqueKeywords.length === 0) {
    return escapeHtml(content);
  }

  const pattern = new RegExp(
    uniqueKeywords.map(escapeRegExp).join('|'),
    caseSensitive ? 'g' : 'gi'
  );
  const keywordClasses = new Map(
    uniqueKeywords.map((keyword, index) => [
      caseSensitive ? keyword : keyword.toLowerCase(),
      index % 5
    ])
  );

  let highlighted = '';
  let lastIndex = 0;
  for (const match of content.matchAll(pattern)) {
    const index = match.index ?? 0;
    highlighted += escapeHtml(content.slice(lastIndex, index));
    const keywordClass = keywordClasses.get(
      caseSensitive ? match[0] : match[0].toLowerCase()
    ) ?? 0;
    highlighted += `<mark class="keyword-${keywordClass}">${escapeHtml(match[0])}</mark>`;
    lastIndex = index + match[0].length;
  }
  highlighted += escapeHtml(content.slice(lastIndex));

  return highlighted;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function collectMatchedKeywords(
  matches: readonly KeywordMatch[],
  startLine: number,
  endLine: number
): string[] {
  const matched = new Set<string>();
  for (const match of matches) {
    if (match.positions.some((position) => position.line >= startLine && position.line <= endLine)) {
      matched.add(match.keyword);
    }
  }
  return Array.from(matched);
}
