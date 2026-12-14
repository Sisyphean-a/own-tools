import * as vscode from 'vscode';

export class Logger {
  private static outputChannel?: vscode.OutputChannel;

  static initialize(context: vscode.ExtensionContext, name: string): void {
    this.outputChannel = vscode.window.createOutputChannel(name);
    context.subscriptions.push(this.outputChannel);
  }

  static log(message: string, ...args: unknown[]): void {
    this.append('INFO', `${message}${formatArgs(args)}`);
  }

  static error(message: string, error?: unknown): void {
    this.append('ERROR', `${message} ${formatError(error)}`);
    this.outputChannel?.show(true);
  }

  static show(): void {
    this.outputChannel?.show();
  }

  private static append(level: string, message: string): void {
    const line = `[${new Date().toLocaleTimeString()}] [${level}] ${message}`;
    if (!this.outputChannel) {
      console.error(line);
      return;
    }
    this.outputChannel.appendLine(line);
  }
}

function formatArgs(args: readonly unknown[]): string {
  return args.length > 0 ? ` ${args.map(stringify).join(' ')}` : '';
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  return error === undefined ? '' : stringify(error);
}

function stringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
