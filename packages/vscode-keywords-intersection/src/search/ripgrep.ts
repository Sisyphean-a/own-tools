import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { SearchConfig } from '../types';

const EXECUTION_TIMEOUT_MS = 30000;
const PROBE_TIMEOUT_MS = 3000;
const MAX_ERROR_OUTPUT = 4000;

let ripgrepPromise: Promise<string | null> | undefined;

/**
 * VS Code 由 Electron 提供，安装目录下自带 @vscode/ripgrep；
 * 找不到内置版本时再查找 PATH，结果进程内缓存。
 */
export function findRipgrep(): Promise<string | null> {
  ripgrepPromise ??= resolveRipgrep();
  return ripgrepPromise;
}

async function resolveRipgrep(): Promise<string | null> {
  for (const candidate of bundledRipgrepCandidates()) {
    if (fs.existsSync(candidate) && await probe(candidate)) {
      return candidate;
    }
  }

  const systemRipgrep = await findOnPath();
  if (systemRipgrep && await probe(systemRipgrep)) {
    return systemRipgrep;
  }
  return null;
}

function bundledRipgrepCandidates(): string[] {
  const binary = process.platform === 'win32' ? 'rg.exe' : 'rg';
  const candidates: string[] = [];

  if (vscode.env.appRoot) {
    candidates.push(
      path.join(vscode.env.appRoot, 'node_modules', '@vscode', 'ripgrep', 'bin', binary)
    );
  }

  const home = os.homedir();
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    const programFiles = process.env.ProgramFiles;
    if (localAppData) {
      candidates.push(path.join(localAppData, 'Programs', 'Microsoft VS Code', 'resources', 'app', 'node_modules', '@vscode', 'ripgrep', 'bin', binary));
    }
    if (programFiles) {
      candidates.push(path.join(programFiles, 'Microsoft VS Code', 'resources', 'app', 'node_modules', '@vscode', 'ripgrep', 'bin', binary));
    }
    candidates.push(path.join(home, 'AppData', 'Local', 'Programs', 'Microsoft VS Code', 'resources', 'app', 'node_modules', '@vscode', 'ripgrep', 'bin', binary));
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Visual Studio Code.app/Contents/Resources/app/node_modules/@vscode/ripgrep/bin/rg');
  } else {
    candidates.push(
      '/usr/share/code/resources/app/node_modules/@vscode/ripgrep/bin/rg',
      '/opt/visual-studio-code/resources/app/node_modules/@vscode/ripgrep/bin/rg'
    );
  }

  return candidates;
}

function findOnPath(): Promise<string | null> {
  return new Promise((resolve) => {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    const child = spawn(finder, ['rg'], { windowsHide: true });
    let output = '';
    let settled = false;

    const finish = (value: string | null): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      child.kill();
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), PROBE_TIMEOUT_MS);
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      output += chunk;
    });
    child.on('error', () => finish(null));
    child.on('close', (code) => {
      if (code !== 0) {
        finish(null);
        return;
      }
      const candidate = output.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
      finish(candidate && fs.existsSync(candidate) ? candidate : null);
    });
  });
}

function probe(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, ['--version'], { windowsHide: true });
    let settled = false;

    const finish = (available: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      child.kill();
      resolve(available);
    };

    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT_MS);
    child.on('error', () => finish(false));
    child.on('close', (code) => finish(code === 0));
  });
}

/**
 * 关键词按字面量匹配，避免正则元字符改变交集语义；`--` 隔离以 `-` 开头的关键词。
 */
export function buildRipgrepArgs(
  keyword: string,
  rootPath: string,
  config: SearchConfig
): string[] {
  const args = [
    '--files-with-matches',
    '--fixed-strings',
    '--no-heading',
    '--no-line-number',
    '--no-config',
    '--no-messages',
    '--color=never'
  ];

  if (!config.caseSensitive) {
    args.push('--ignore-case');
  }
  for (const pattern of config.ignorePatterns) {
    args.push('--glob', `!${pattern}`);
  }
  for (const pattern of config.includePatterns) {
    args.push('--glob', pattern);
  }

  args.push('--', keyword, rootPath);
  return args;
}

type RipgrepRunResult =
  | { status: 'ok'; files: string[] }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export type RipgrepSearchResult =
  | { status: 'ok'; files: string[] }
  | { status: 'cancelled' }
  | { status: 'unavailable' };

/**
 * 每个关键词调用一次 rg，再取文件集合交集；任一步失败都交回调用方回退 JavaScript 搜索。
 */
export async function searchWithRipgrep(
  keywords: readonly string[],
  rootPath: string,
  config: SearchConfig,
  token: vscode.CancellationToken,
  report: (message: string, increment?: number) => void
): Promise<RipgrepSearchResult> {
  const ripgrepPath = await findRipgrep();
  if (!ripgrepPath) {
    return { status: 'unavailable' };
  }

  const fileSets: Set<string>[] = [];
  const increment = keywords.length > 0 ? 30 / keywords.length : 0;

  for (let index = 0; index < keywords.length; index++) {
    if (token.isCancellationRequested) {
      return { status: 'cancelled' };
    }

    report(`正在用 ripgrep 搜索关键词 "${keywords[index]}" (${index + 1}/${keywords.length})...`, increment);
    const result = await runRipgrep(
      ripgrepPath,
      buildRipgrepArgs(keywords[index], rootPath, config),
      rootPath,
      token
    );

    if (result.status === 'cancelled') {
      return result;
    }
    if (result.status === 'error') {
      console.warn(`ripgrep 搜索失败，回退 JavaScript 搜索: ${result.message}`);
      return { status: 'unavailable' };
    }
    fileSets.push(new Set(result.files));
  }

  if (fileSets.length === 0) {
    return { status: 'ok', files: [] };
  }

  let intersection = fileSets[0];
  for (let index = 1; index < fileSets.length; index++) {
    const current = fileSets[index];
    intersection = new Set(Array.from(intersection).filter((file) => current.has(file)));
  }

  return { status: 'ok', files: Array.from(intersection) };
}

function runRipgrep(
  command: string,
  args: readonly string[],
  rootPath: string,
  token: vscode.CancellationToken
): Promise<RipgrepRunResult> {
  return new Promise((resolve) => {
    if (token.isCancellationRequested) {
      resolve({ status: 'cancelled' });
      return;
    }

    const child = spawn(command, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (result: RipgrepRunResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      cancellation?.dispose();
      child.kill();
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({ status: 'error', message: 'ripgrep 搜索超时' });
    }, EXECUTION_TIMEOUT_MS);

    const cancellation = token.onCancellationRequested(() => {
      finish({ status: 'cancelled' });
    });

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      if (stderr.length < MAX_ERROR_OUTPUT) {
        stderr += chunk;
      }
    });

    child.on('error', (error) => {
      finish({ status: 'error', message: error.message });
    });
    child.on('close', (code) => {
      if (code === 0) {
        const files = stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((file) => path.isAbsolute(file) ? file : path.resolve(rootPath, file));
        finish({ status: 'ok', files: Array.from(new Set(files)) });
        return;
      }
      if (code === 1) {
        finish({ status: 'ok', files: [] });
        return;
      }
      finish({ status: 'error', message: `ripgrep 退出码 ${code}: ${stderr.trim()}` });
    });
  });
}
