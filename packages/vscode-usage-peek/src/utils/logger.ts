import * as vscode from 'vscode';

export class Logger implements vscode.Disposable {
  private readonly channel = vscode.window.createOutputChannel('Usage Peek');

  info(message: string): void {
    this.channel.appendLine(`[Usage Peek] ${message}`);
  }

  error(message: string, error: unknown): void {
    const detail = error instanceof Error ? error.stack ?? error.message : String(error);
    this.channel.appendLine(`[Usage Peek] ${message}\n${detail}`);
  }

  show(): void {
    this.channel.show(true);
  }

  dispose(): void {
    this.channel.dispose();
  }
}
