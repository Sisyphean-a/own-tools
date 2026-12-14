import * as vscode from 'vscode';
import { readSearchConfig } from '../config';
import { SearchProgress, SearchResult } from '../types';
import { collectWorkspaceFiles, scanFiles } from './fileScanner';
import { isIgnoredPath } from './glob';
import { searchWithRipgrep } from './ripgrep';

export interface SearchServiceLog {
  (message: string): void;
}

export interface SearchServiceDependencies {
  readConfig: typeof readSearchConfig;
  searchRipgrep: typeof searchWithRipgrep;
  collectWorkspaceFiles: typeof collectWorkspaceFiles;
  scanFiles: typeof scanFiles;
}

const defaultDependencies: SearchServiceDependencies = {
  readConfig: readSearchConfig,
  searchRipgrep: searchWithRipgrep,
  collectWorkspaceFiles,
  scanFiles
};

/**
 * 搜索编排：优先 ripgrep 拿候选文件，随后由同一套文件扫描逻辑生成结果；
 * ripgrep 不可用或失败时回退到工作区枚举 + JavaScript 扫描。
 */
export class SearchService {
  constructor(
    private readonly log: SearchServiceLog = () => undefined,
    private readonly dependencies: SearchServiceDependencies = defaultDependencies
  ) {}

  async search(
    keywords: readonly string[],
    progress: SearchProgress,
    token: vscode.CancellationToken
  ): Promise<SearchResult[]> {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      throw new Error('没有打开的工作区文件夹');
    }

    const config = this.dependencies.readConfig();
    const relativePath = (fsPath: string): string => vscode.workspace.asRelativePath(fsPath, false);
    const reportError = (message: string, error: unknown): void => {
      const detail = error instanceof Error ? error.message : String(error);
      this.log(`${message}: ${detail}`);
    };

    progress.report('正在扫描文件...', 0);
    const ripgrepResult = await this.dependencies.searchRipgrep(
      keywords,
      folders[0].uri.fsPath,
      config,
      token,
      (message, increment) => progress.report(message, increment)
    );

    if (ripgrepResult.status === 'cancelled' || token.isCancellationRequested) {
      return [];
    }

    let candidates: string[];
    if (ripgrepResult.status === 'ok') {
      candidates = ripgrepResult.files.filter(
        (filePath) => !isIgnoredPath(relativePath(filePath), config.ignorePatterns)
      );
    } else {
      progress.report('ripgrep 不可用，使用 JavaScript 搜索...', 5);
      const files = await this.dependencies.collectWorkspaceFiles(config, token);
      candidates = files.map((file) => file.fsPath);
    }

    if (token.isCancellationRequested) {
      return [];
    }

    progress.report(`找到 ${candidates.length} 个候选文件，开始校验关键词...`, 10);
    const results = await this.dependencies.scanFiles(
      candidates,
      keywords,
      config,
      relativePath,
      progress,
      token,
      reportError
    );

    results.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
    return results;
  }
}
