export interface MatchPosition {
  /** 1 基行号 */
  line: number;
  /** 1 基列号 */
  column: number;
  lineText: string;
}

export interface KeywordMatch {
  keyword: string;
  positions: MatchPosition[];
}

export interface PreviewSnippet {
  startLine: number;
  endLine: number;
  content: string;
  /** 已转义并包裹 <mark> 的 HTML，可直接交给 Webview */
  highlightedContent: string;
  matchedKeywords: string[];
}

export interface FilePreview {
  snippets: PreviewSnippet[];
  totalLines: number;
  encoding: string;
}

export interface SearchResult {
  filePath: string;
  relativePath: string;
  matches: KeywordMatch[];
  fileSize: number;
  preview?: FilePreview;
  lastModified?: Date;
  fileType?: string;
}

export interface SearchProgress {
  report(message: string, increment?: number): void;
}

export interface SearchConfig {
  ignorePatterns: string[];
  includePatterns: string[];
  caseSensitive: boolean;
  wholeWord: boolean;
  /** 单位 KB */
  maxFileSizeKb: number;
}
