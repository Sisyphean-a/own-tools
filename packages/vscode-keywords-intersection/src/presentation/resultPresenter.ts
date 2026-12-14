import * as vscode from 'vscode';
import { SearchResult } from '../types';
import { openFileAndHighlight } from './openFile';

interface SearchResultItem extends vscode.QuickPickItem {
  searchResult: SearchResult;
  keywords: string[];
}

export class ResultPresenter {
  constructor(private readonly output: vscode.OutputChannel) {}

  async showQuickPick(keywords: readonly string[], results: readonly SearchResult[]): Promise<void> {
    if (results.length === 0) {
      void vscode.window.showInformationMessage(
        `没有找到同时包含所有关键词 [${keywords.join(', ')}] 的文件`
      );
      return;
    }

    const items: SearchResultItem[] = results.map((result) => {
      const totalMatches = result.matches.reduce(
        (sum, match) => sum + match.positions.length,
        0
      );
      const matchInfo = result.matches
        .map((match) => `${match.keyword}(${match.positions.length})`)
        .join(', ');

      return {
        label: `$(file) ${result.relativePath.split(/[/\\]/).pop() ?? result.relativePath}`,
        description: result.relativePath,
        detail: `匹配: ${matchInfo} | 大小: ${formatFileSize(result.fileSize)} | 总匹配数: ${totalMatches}`,
        searchResult: result,
        keywords: [...keywords]
      };
    });

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: `找到 ${results.length} 个文件包含所有关键词 [${keywords.join(', ')}]`,
      matchOnDescription: true,
      matchOnDetail: true
    });

    if (selected) {
      await openFileAndHighlight(
        selected.searchResult.filePath,
        selected.keywords,
        selected.searchResult
      );
    }
  }

  showDetails(
    keywords: readonly string[],
    results: readonly SearchResult[],
    autoShow = false
  ): void {
    this.output.clear();

    if (results.length === 0) {
      this.output.appendLine('没有找到同时包含所有关键词的文件:');
      this.output.appendLine(`关键词: [${keywords.join(', ')}]`);
      this.output.appendLine('');
      this.output.appendLine('建议:');
      this.output.appendLine('1. 检查关键词拼写');
      this.output.appendLine('2. 尝试减少关键词数量');
      this.output.appendLine('3. 检查文件类型与忽略模式配置');
    } else {
      this.output.appendLine('关键词交集搜索结果');
      this.output.appendLine('='.repeat(50));
      this.output.appendLine(`搜索关键词: [${keywords.join(', ')}]`);
      this.output.appendLine(`找到文件数: ${results.length}`);
      this.output.appendLine(`搜索时间: ${new Date().toLocaleString()}`);
      this.output.appendLine('');

      results.forEach((result, index) => {
        this.output.appendLine(`${index + 1}. ${result.relativePath}`);
        this.output.appendLine(`   文件大小: ${formatFileSize(result.fileSize)}`);

        for (const match of result.matches) {
          this.output.appendLine(`   关键词 "${match.keyword}": ${match.positions.length} 处匹配`);
          for (const position of match.positions.slice(0, 3)) {
            this.output.appendLine(
              `     第${position.line}行,第${position.column}列: ${position.lineText}`
            );
          }
          if (match.positions.length > 3) {
            this.output.appendLine(`     ... 还有 ${match.positions.length - 3} 处匹配`);
          }
        }
        this.output.appendLine('');
      });

      const totalMatches = results.reduce(
        (sum, result) => sum + result.matches.reduce(
          (matchSum, match) => matchSum + match.positions.length,
          0
        ),
        0
      );
      const totalSize = results.reduce((sum, result) => sum + result.fileSize, 0);

      this.output.appendLine('统计信息:');
      this.output.appendLine(`- 总匹配次数: ${totalMatches}`);
      this.output.appendLine(`- 平均每文件匹配: ${(totalMatches / results.length).toFixed(1)} 次`);
      this.output.appendLine(`- 文件总大小: ${formatFileSize(totalSize)}`);
    }

    if (autoShow) {
      this.output.show();
    }
  }

  showOutput(): void {
    this.output.show();
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) {
    return '0 B';
  }

  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  return `${parseFloat((bytes / 1024 ** index).toFixed(1))} ${units[index]}`;
}
