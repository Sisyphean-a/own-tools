import * as vscode from 'vscode';
import { SearchService } from './search/searchService';
import { ResultPresenter } from './presentation/resultPresenter';
import { SearchResultTreeProvider } from './presentation/treeProvider';
import { SearchWebviewPanel } from './presentation/webviewPanel';
import { openFileAndHighlight } from './presentation/openFile';
import { SearchResult } from './types';

const OUTPUT_NAME = '关键词交集搜索';

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel(OUTPUT_NAME);
  const searchService = new SearchService((line) => output.appendLine(line));
  const presenter = new ResultPresenter(output);
  const treeProvider = new SearchResultTreeProvider();
  const treeView = vscode.window.createTreeView('intersectionSearchResults', {
    treeDataProvider: treeProvider,
    showCollapseAll: true
  });

  context.subscriptions.push(
    output,
    treeView,
    treeProvider,
    new vscode.Disposable(() => SearchWebviewPanel.currentPanel?.dispose()),
    vscode.commands.registerCommand('intersectionSearch.searchKeywords', () =>
      runSearchCommand(searchService, presenter, treeProvider, output)
    ),
    vscode.commands.registerCommand('intersectionSearch.openWebview', () => {
      SearchWebviewPanel.createOrShow(
        context.extensionUri,
        searchService,
        presenter,
        treeProvider
      );
    }),
    vscode.commands.registerCommand(
      'intersectionSearch.openFile',
      async (filePath: unknown, keywords: unknown, searchResult?: SearchResult) => {
        if (typeof filePath !== 'string') {
          return;
        }
        await openFileAndHighlight(filePath, normalizeKeywords(keywords), searchResult);
      }
    )
  );
}

export function deactivate(): void {
  // 资源由 context.subscriptions 释放
}

async function runSearchCommand(
  searchService: SearchService,
  presenter: ResultPresenter,
  treeProvider: SearchResultTreeProvider,
  output: vscode.OutputChannel
): Promise<void> {
  const input = await vscode.window.showInputBox({
    prompt: '请输入关键词（多个词用空格分隔，例如：项目代码 项目名称）',
    placeHolder: '关键词1 关键词2 关键词3...',
    validateInput: (value) => {
      const keywords = parseKeywords(value);
      if (keywords.length === 0) {
        return '请输入至少一个关键词';
      }
      return keywords.length < 2 ? '请输入至少两个关键词以进行交集搜索' : null;
    }
  });

  if (!input) {
    return;
  }

  const keywords = parseKeywords(input);
  if (keywords.length < 2) {
    void vscode.window.showWarningMessage('请输入至少两个关键词进行交集搜索');
    return;
  }

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: '正在搜索包含所有关键词的文件...',
      cancellable: true
    },
    async (progress, token) => {
      try {
        const results = await searchService.search(
          keywords,
          { report: (message, increment) => progress.report({ message, increment }) },
          token
        );
        if (token.isCancellationRequested) {
          return;
        }

        treeProvider.updateResults(keywords, results);
        void vscode.commands.executeCommand(
          'setContext',
          'intersectionSearch:hasResults',
          results.length > 0
        );
        presenter.showDetails(keywords, results, false);
        await presenter.showQuickPick(keywords, results);
      } catch (error) {
        const message = error instanceof Error ? error.message : '未知错误';
        output.appendLine(`搜索失败: ${message}`);
        void vscode.window.showErrorMessage(`搜索失败: ${message}`);
      }
    }
  );
}

function parseKeywords(value: string): string[] {
  return value.trim().split(/\s+/).filter(Boolean);
}

function normalizeKeywords(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}
