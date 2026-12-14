import * as vscode from 'vscode';
import { readSearchConfig } from '../config';
import { findKeywordPositions } from '../search/matcher';
import { KeywordMatch, SearchResult } from '../types';

/**
 * 统一快速选择器、结果树和 Webview 的打开/高亮行为。
 * 有完整搜索结果时按已计算的匹配位置标注，否则按当前编辑器内容重新匹配。
 */
export async function openFileAndHighlight(
  filePath: string,
  keywords: readonly string[],
  searchResult?: SearchResult
): Promise<void> {
  try {
    const document = await vscode.workspace.openTextDocument(filePath);
    const editor = await vscode.window.showTextDocument(document);
    const ranges = buildHighlightRanges(document, keywords, searchResult);
    if (ranges.length === 0) {
      return;
    }

    const decoration = vscode.window.createTextEditorDecorationType({
      backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
      border: '1px solid',
      borderColor: new vscode.ThemeColor('editor.findMatchBorder')
    });

    editor.setDecorations(decoration, ranges);
    editor.selection = new vscode.Selection(ranges[0].start, ranges[0].start);
    editor.revealRange(ranges[0], vscode.TextEditorRevealType.InCenter);
    setTimeout(() => decoration.dispose(), 5000);
  } catch (error) {
    console.error(`打开文件失败: ${filePath}`, error);
    void vscode.window.showErrorMessage(`无法打开文件: ${filePath.split(/[/\\]/).pop() ?? filePath}`);
  }
}

function buildHighlightRanges(
  document: vscode.TextDocument,
  keywords: readonly string[],
  searchResult?: SearchResult
): vscode.Range[] {
  if (searchResult) {
    return searchResult.matches.flatMap((match) =>
      match.positions.map((position) => {
        const start = new vscode.Position(position.line - 1, position.column - 1);
        return new vscode.Range(start, start.translate(0, match.keyword.length));
      })
    );
  }

  const config = readSearchConfig();
  const lines = document.getText().split(/\r?\n/);
  const matches: KeywordMatch[] = keywords.map((keyword) => ({
    keyword,
    positions: findKeywordPositions(lines, keyword, {
      caseSensitive: config.caseSensitive,
      wholeWord: config.wholeWord
    })
  }));

  return matches.flatMap((match) =>
    match.positions.map((position) => {
      const start = new vscode.Position(position.line - 1, position.column - 1);
      return new vscode.Range(start, start.translate(0, match.keyword.length));
    })
  );
}
