import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { SearchConfig, SearchProgress, SearchResult } from '../types';
import { isIgnoredPath } from './glob';
import { findKeywordPositions } from './matcher';
import { buildFilePreview } from './preview';

const MAX_FILES_PER_PATTERN = 10000;
const DEFAULT_CONCURRENCY = 8;

export type RelativePathResolver = (fsPath: string) => string;
export type ErrorReporter = (message: string, error: unknown) => void;

/**
 * 扫描单个文件并生成完整结果。文件过大、缺少任一关键词或读取失败时返回 null。
 */
export async function scanFile(
  filePath: string,
  keywords: readonly string[],
  config: SearchConfig,
  toRelativePath: RelativePathResolver,
  onError: ErrorReporter
): Promise<SearchResult | null> {
  try {
    const stats = await fs.promises.stat(filePath);
    const maxBytes = config.maxFileSizeKb * 1024;
    if (stats.size > maxBytes) {
      return null;
    }

    const content = await fs.promises.readFile(filePath, 'utf8');
    if (Buffer.byteLength(content, 'utf8') > maxBytes) {
      return null;
    }

    const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
    const options = {
      caseSensitive: config.caseSensitive,
      wholeWord: config.wholeWord
    };
    const matches = keywords.map((keyword) => ({
      keyword,
      positions: findKeywordPositions(lines, keyword, options)
    }));

    if (matches.some((match) => match.positions.length === 0)) {
      return null;
    }

    return {
      filePath,
      relativePath: toRelativePath(filePath),
      matches,
      fileSize: stats.size,
      preview: buildFilePreview(lines, matches, keywords, config.caseSensitive),
      lastModified: stats.mtime,
      fileType: path.extname(filePath).toLowerCase()
    };
  } catch (error) {
    onError(`读取文件失败: ${filePath}`, error);
    return null;
  }
}

export async function scanFiles(
  files: readonly string[],
  keywords: readonly string[],
  config: SearchConfig,
  toRelativePath: RelativePathResolver,
  progress: SearchProgress,
  token: vscode.CancellationToken,
  onError: ErrorReporter,
  concurrency = DEFAULT_CONCURRENCY
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  let nextIndex = 0;
  let processed = 0;
  const workerCount = Math.max(1, Math.min(concurrency, files.length));

  const runWorker = async (): Promise<void> => {
    while (!token.isCancellationRequested) {
      const index = nextIndex++;
      if (index >= files.length) {
        return;
      }

      const result = await scanFile(files[index], keywords, config, toRelativePath, onError);
      if (result) {
        results.push(result);
      }

      processed++;
      if (processed % 10 === 0 || processed === files.length) {
        progress.report(
          `已搜索 ${processed}/${files.length} 个文件，找到 ${results.length} 个匹配文件`,
          files.length > 0 ? 60 / files.length : 0
        );
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * 按包含模式枚举工作区文件；每个模式最多 10000 个，忽略模式在枚举后统一过滤并去重。
 */
export async function collectWorkspaceFiles(
  config: SearchConfig,
  token: vscode.CancellationToken
): Promise<vscode.Uri[]> {
  const files = new Map<string, vscode.Uri>();
  const toRelativePath = (fsPath: string): string => vscode.workspace.asRelativePath(fsPath, false);

  for (const pattern of config.includePatterns) {
    if (token.isCancellationRequested) {
      break;
    }
    try {
      const matches = await vscode.workspace.findFiles(pattern, undefined, MAX_FILES_PER_PATTERN);
      for (const file of matches) {
        if (isIgnoredPath(toRelativePath(file.fsPath), config.ignorePatterns)) {
          continue;
        }
        files.set(file.fsPath, file);
      }
    } catch (error) {
      console.error(`搜索模式 ${pattern} 失败`, error);
    }
  }

  return Array.from(files.values());
}
