import { MatchPosition } from '../types';

export interface MatchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 按行查找关键词位置。大小写与全字匹配规则同时用于命中判断和位置展示，
 * 避免出现“判定命中但找不到位置”的不一致。
 */
export function findKeywordPositions(
  lines: readonly string[],
  keyword: string,
  options: MatchOptions
): MatchPosition[] {
  if (!keyword) {
    return [];
  }

  const needle = options.caseSensitive ? keyword : keyword.toLowerCase();
  const wordPattern = options.wholeWord
    ? new RegExp(`\\b${escapeRegExp(needle)}\\b`, options.caseSensitive ? 'g' : 'gi')
    : undefined;
  const positions: MatchPosition[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const haystack = options.caseSensitive ? line : line.toLowerCase();

    if (wordPattern) {
      wordPattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = wordPattern.exec(haystack)) !== null) {
        positions.push({
          line: lineIndex + 1,
          column: match.index + 1,
          lineText: line.trim()
        });
        if (match.index === wordPattern.lastIndex) {
          wordPattern.lastIndex++;
        }
      }
      continue;
    }

    let fromIndex = 0;
    while (fromIndex <= haystack.length) {
      const foundIndex = haystack.indexOf(needle, fromIndex);
      if (foundIndex === -1) {
        break;
      }
      positions.push({
        line: lineIndex + 1,
        column: foundIndex + 1,
        lineText: line.trim()
      });
      fromIndex = foundIndex + needle.length;
    }
  }

  return positions;
}
