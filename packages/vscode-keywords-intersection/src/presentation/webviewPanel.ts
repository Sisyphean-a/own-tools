import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { readSearchConfig, toConfigDto, updateSearchConfig, validateConfigDto } from '../config';
import { SearchService } from '../search/searchService';
import { openFileAndHighlight } from './openFile';
import { ResultPresenter } from './resultPresenter';
import { SearchResultTreeProvider } from './treeProvider';

interface WebviewMessage {
  command?: unknown;
  keywords?: unknown;
  filePath?: unknown;
  config?: unknown;
  text?: unknown;
}

export class SearchWebviewPanel {
  public static currentPanel: SearchWebviewPanel | undefined;

  private readonly disposables: vscode.Disposable[] = [];
  private treeProvider?: SearchResultTreeProvider;
  private searchTokenSource?: vscode.CancellationTokenSource;
  private disposed = false;

  static createOrShow(
    extensionUri: vscode.Uri,
    searchService: SearchService,
    presenter: ResultPresenter,
    treeProvider?: SearchResultTreeProvider
  ): SearchWebviewPanel {
    const column = vscode.window.activeTextEditor?.viewColumn;

    if (SearchWebviewPanel.currentPanel) {
      SearchWebviewPanel.currentPanel.panel.reveal(column);
      SearchWebviewPanel.currentPanel.treeProvider = treeProvider;
      return SearchWebviewPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'intersectionSearch',
      '关键词交集搜索',
      column ?? vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')]
      }
    );

    SearchWebviewPanel.currentPanel = new SearchWebviewPanel(
      panel,
      extensionUri,
      searchService,
      presenter,
      treeProvider
    );
    return SearchWebviewPanel.currentPanel;
  }

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly extensionUri: vscode.Uri,
    private readonly searchService: SearchService,
    private readonly presenter: ResultPresenter,
    treeProvider?: SearchResultTreeProvider
  ) {
    this.treeProvider = treeProvider;
    this.panel.webview.html = this.renderHtml();
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      (message: WebviewMessage) => this.handleMessage(message),
      null,
      this.disposables
    );
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    SearchWebviewPanel.currentPanel = undefined;
    this.searchTokenSource?.cancel();
    this.searchTokenSource?.dispose();
    while (this.disposables.length > 0) {
      this.disposables.pop()?.dispose();
    }
    this.panel.dispose();
  }

  private async handleMessage(message: WebviewMessage): Promise<void> {
    switch (message.command) {
      case 'search':
        await this.handleSearch(message.keywords);
        break;
      case 'openFile':
        await this.handleOpenFile(message.filePath, message.keywords);
        break;
      case 'getConfig':
        this.post({
          command: 'configData',
          config: toConfigDto(readSearchConfig())
        });
        break;
      case 'updateConfig':
        await this.handleUpdateConfig(message.config);
        break;
      case 'showLog':
        this.presenter.showOutput();
        break;
      case 'copyToClipboard':
        await this.handleCopyToClipboard(message.text);
        break;
    }
  }

  private async handleSearch(rawKeywords: unknown): Promise<void> {
    const keywords = normalizeKeywords(rawKeywords);
    if (keywords.length === 0) {
      this.post({ command: 'searchError', message: '请输入至少一个关键词' });
      return;
    }

    this.searchTokenSource?.cancel();
    this.searchTokenSource?.dispose();
    const tokenSource = new vscode.CancellationTokenSource();
    this.searchTokenSource = tokenSource;

    this.post({ command: 'searchStarted', keywords });
    try {
      const results = await this.searchService.search(
        keywords,
        { report: (message, increment) => this.post({ command: 'searchProgress', progress: { message, increment } }) },
        tokenSource.token
      );

      if (tokenSource.token.isCancellationRequested || this.disposed) {
        return;
      }

      this.post({ command: 'searchCompleted', results, keywords });
      this.treeProvider?.updateResults(keywords, results);
      void vscode.commands.executeCommand('setContext', 'intersectionSearch:hasResults', results.length > 0);
      this.presenter.showDetails(keywords, results, false);
    } catch (error) {
      if (!tokenSource.token.isCancellationRequested) {
        this.post({
          command: 'searchError',
          message: error instanceof Error ? error.message : '搜索失败'
        });
      }
    } finally {
      if (this.searchTokenSource === tokenSource) {
        this.searchTokenSource = undefined;
      }
      tokenSource.dispose();
    }
  }

  private async handleOpenFile(rawFilePath: unknown, rawKeywords: unknown): Promise<void> {
    if (typeof rawFilePath !== 'string' || rawFilePath.length === 0) {
      return;
    }
    await openFileAndHighlight(rawFilePath, normalizeKeywords(rawKeywords));
  }

  private async handleUpdateConfig(rawConfig: unknown): Promise<void> {
    try {
      const patch = validateConfigDto(rawConfig);
      await updateSearchConfig(patch);
      this.post({ command: 'configUpdated', success: true });
      void vscode.window.showInformationMessage('配置已保存');
    } catch (error) {
      const message = error instanceof Error ? error.message : '配置更新失败';
      this.post({ command: 'configUpdated', success: false, message });
      void vscode.window.showErrorMessage(`配置保存失败: ${message}`);
    }
  }

  private async handleCopyToClipboard(rawText: unknown): Promise<void> {
    if (typeof rawText !== 'string') {
      return;
    }
    try {
      await vscode.env.clipboard.writeText(rawText);
    } catch (error) {
      void vscode.window.showErrorMessage(
        `复制失败: ${error instanceof Error ? error.message : '未知错误'}`
      );
    }
  }

  private post(message: unknown): void {
    if (!this.disposed) {
      void this.panel.webview.postMessage(message);
    }
  }

  private renderHtml(): string {
    const webview = this.panel.webview;
    const mediaUri = (...parts: string[]): vscode.Uri => webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', ...parts)
    );
    const nonce = randomBytes(16).toString('hex');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="${mediaUri('reset.css')}" rel="stylesheet">
  <link href="${mediaUri('vscode.css')}" rel="stylesheet">
  <link href="${mediaUri('main.css')}" rel="stylesheet">
  <title>关键词交集搜索</title>
</head>
<body>
  <div class="search-container">
    <div class="search-header">
      <h1>🔍 关键词交集搜索</h1>
    </div>

    <div class="search-input-section">
      <div class="input-group">
        <input type="text" id="keywordsInput" placeholder="输入关键词（空格分隔）..." />
        <button id="searchBtn" class="search-btn">搜索</button>
      </div>

      <div class="search-options">
        <label class="checkbox-label">
          <input type="checkbox" id="caseSensitive" />
          <span class="checkmark"></span>
          区分大小写
        </label>
        <label class="checkbox-label">
          <input type="checkbox" id="includeSubdirs" checked />
          <span class="checkmark"></span>
          包含子目录
        </label>
        <label class="checkbox-label">
          <input type="checkbox" id="wholeWord" />
          <span class="checkmark"></span>
          全字匹配 (Alt+W)
        </label>
      </div>
    </div>

    <div class="search-progress hidden" id="searchProgress">
      <div class="progress-bar">
        <div class="progress-fill" id="progressFill"></div>
      </div>
      <div class="progress-text" id="progressText">准备搜索...</div>
    </div>

    <div class="search-stats hidden" id="searchStats">
      <div class="stats-compact-row">
        <span id="statsText">找到 0 个文件</span>
      </div>
    </div>

    <div class="filter-section hidden" id="filterSection">
      <div class="filter-header">
        <span class="filter-title">🔍 过滤结果</span>
        <div class="filter-quick-actions">
          <select id="fileTypeFilter" class="filter-select-small">
            <option value="">文件类型</option>
            <option value=".js">JavaScript</option>
            <option value=".ts">TypeScript</option>
            <option value=".jsx">React JSX</option>
            <option value=".jsp">JSP</option>
            <option value=".tsx">React TSX</option>
            <option value=".vue">Vue</option>
            <option value=".html">HTML</option>
            <option value=".css">CSS</option>
            <option value=".scss">SCSS</option>
            <option value=".json">JSON</option>
            <option value=".md">Markdown</option>
            <option value=".py">Python</option>
            <option value=".java">Java</option>
          </select>
          <select id="fileSizeFilter" class="filter-select-small">
            <option value="">文件大小</option>
            <option value="small">&lt; 10KB</option>
            <option value="medium">10KB-100KB</option>
            <option value="large">100KB-1MB</option>
            <option value="xlarge">&gt; 1MB</option>
          </select>
          <select id="modifiedTimeFilter" class="filter-select-small">
            <option value="">修改时间</option>
            <option value="today">今天</option>
            <option value="week">本周</option>
            <option value="month">本月</option>
            <option value="older">更早</option>
          </select>
          <input type="number" id="minMatchesFilter" class="filter-input-small" placeholder="最少匹配数" min="1">
          <button id="clearFilters" class="action-btn-small">清除</button>
        </div>
      </div>
    </div>

    <div class="search-results" id="searchResults">
      <div class="no-results" id="noResults">
        <p>💡 输入关键词开始搜索</p>
        <p class="text-small margin-top-small opacity-70">支持多个关键词，用空格分隔</p>
      </div>
    </div>

    <div class="pagination-section hidden" id="paginationSection">
      <div class="pagination-info">
        <span id="paginationInfo">第 1 页，共 1 页</span>
        <select id="pageSizeSelect" class="page-size-select">
          <option value="10">每页 10 项</option>
          <option value="20" selected>每页 20 项</option>
          <option value="50">每页 50 项</option>
          <option value="100">每页 100 项</option>
        </select>
      </div>
      <div class="pagination-controls">
        <button id="firstPageBtn" class="pagination-btn" disabled>⏮️</button>
        <button id="prevPageBtn" class="pagination-btn" disabled>⬅️</button>
        <div class="page-numbers" id="pageNumbers"></div>
        <button id="nextPageBtn" class="pagination-btn" disabled>➡️</button>
        <button id="lastPageBtn" class="pagination-btn" disabled>⏭️</button>
      </div>
    </div>

    <div class="search-actions">
      <div class="action-buttons">
        <button id="configBtn" class="action-btn">⚙️ 配置</button>
        <button id="clearBtn" class="action-btn">🗑️ 清除</button>
      </div>

      <div class="keyboard-shortcuts">
        <span class="shortcut">Ctrl+Enter</span> 搜索 |
        <span class="shortcut">Ctrl+K</span> 聚焦 |
        <span class="shortcut">Esc</span> 清除
      </div>
    </div>
  </div>

  <script nonce="${nonce}" src="${mediaUri('main.js')}"></script>
</body>
</html>`;
  }
}

function normalizeKeywords(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}
