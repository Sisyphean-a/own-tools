import * as vscode from 'vscode';
import { KeywordMatch, SearchResult } from '../types';

export class SearchResultTreeProvider implements vscode.TreeDataProvider<SearchResultTreeItem> {
  private readonly changeEmitter = new vscode.EventEmitter<SearchResultTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this.changeEmitter.event;

  private results: SearchResult[] = [];
  private keywords: string[] = [];

  refresh(): void {
    this.changeEmitter.fire();
  }

  updateResults(keywords: readonly string[], results: readonly SearchResult[]): void {
    this.keywords = [...keywords];
    this.results = [...results];
    this.refresh();
  }

  getTreeItem(element: SearchResultTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: SearchResultTreeItem): vscode.TreeItem[] {
    if (!element) {
      return this.results.map((result) => new SearchResultTreeItem(
        result.relativePath.split(/[/\\]/).pop() ?? result.relativePath,
        result.relativePath,
        vscode.TreeItemCollapsibleState.Collapsed,
        result,
        this.keywords
      ));
    }

    if (element.searchResult) {
      return element.searchResult.matches.map((match) => new SearchResultTreeItem(
        `${match.keyword} (${match.positions.length} 处匹配)`,
        `关键词: ${match.keyword}`,
        vscode.TreeItemCollapsibleState.None,
        undefined,
        this.keywords,
        match
      ));
    }

    return [];
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }
}

export class SearchResultTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    tooltip: string,
    collapsibleState: vscode.TreeItemCollapsibleState,
    readonly searchResult?: SearchResult,
    readonly keywords?: readonly string[],
    readonly match?: KeywordMatch
  ) {
    super(label, collapsibleState);
    this.tooltip = tooltip;

    if (searchResult) {
      this.iconPath = new vscode.ThemeIcon('file');
      this.command = {
        command: 'intersectionSearch.openFile',
        title: '打开文件',
        arguments: [searchResult.filePath, keywords, searchResult]
      };
      this.contextValue = 'searchResultFile';
    } else if (match) {
      this.iconPath = new vscode.ThemeIcon('search');
      this.contextValue = 'searchResultMatch';
    }
  }
}
