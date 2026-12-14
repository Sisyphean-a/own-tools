import * as vscode from 'vscode';
import { SearchConfig } from './types';

export const CONFIG_NAMESPACE = 'intersectionSearch';

export const DEFAULT_IGNORE_PATTERNS = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/*.min.js',
  '**/*.map'
];

export const DEFAULT_INCLUDE_PATTERNS = [
  '**/*.js', '**/*.ts', '**/*.jsx', '**/*.jsp', '**/*.tsx',
  '**/*.vue', '**/*.html', '**/*.css', '**/*.scss',
  '**/*.less', '**/*.json', '**/*.md', '**/*.txt',
  '**/*.py', '**/*.java', '**/*.c', '**/*.cpp',
  '**/*.h', '**/*.php', '**/*.rb', '**/*.go',
  '**/*.rs', '**/*.xml', '**/*.yaml', '**/*.yml'
];

/** Webview 使用的配置字段，沿用 package.json 中的键名 */
export interface SearchConfigDto {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  maxFileSize?: number;
  includePatterns?: string[];
  ignorePatterns?: string[];
}

export function readSearchConfig(): SearchConfig {
  const configuration = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
  return {
    ignorePatterns: configuration.get<string[]>('ignorePatterns', DEFAULT_IGNORE_PATTERNS),
    includePatterns: configuration.get<string[]>('includePatterns', DEFAULT_INCLUDE_PATTERNS),
    caseSensitive: configuration.get<boolean>('caseSensitive', false),
    wholeWord: configuration.get<boolean>('wholeWord', false),
    maxFileSizeKb: configuration.get<number>('maxFileSize', 1024)
  };
}

export function toConfigDto(config: SearchConfig): Required<SearchConfigDto> {
  return {
    caseSensitive: config.caseSensitive,
    wholeWord: config.wholeWord,
    maxFileSize: config.maxFileSizeKb,
    includePatterns: config.includePatterns,
    ignorePatterns: config.ignorePatterns
  };
}

/**
 * 校验 Webview 提交的配置，拒绝类型不符的值，避免把任意对象写入全局设置。
 */
export function validateConfigDto(input: unknown): SearchConfigDto {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('配置格式无效');
  }

  const value = input as Record<string, unknown>;
  const patch: SearchConfigDto = {};

  if (value.caseSensitive !== undefined) {
    patch.caseSensitive = requireBoolean(value.caseSensitive, 'caseSensitive');
  }
  if (value.wholeWord !== undefined) {
    patch.wholeWord = requireBoolean(value.wholeWord, 'wholeWord');
  }
  if (value.maxFileSize !== undefined) {
    patch.maxFileSize = requirePositiveNumber(value.maxFileSize, 'maxFileSize');
  }
  if (value.includePatterns !== undefined) {
    patch.includePatterns = requireStringArray(value.includePatterns, 'includePatterns');
  }
  if (value.ignorePatterns !== undefined) {
    patch.ignorePatterns = requireStringArray(value.ignorePatterns, 'ignorePatterns');
  }

  return patch;
}

export async function updateSearchConfig(patch: SearchConfigDto): Promise<void> {
  const configuration = vscode.workspace.getConfiguration(CONFIG_NAMESPACE);
  const updates: Array<Thenable<void>> = [];
  const target = vscode.ConfigurationTarget.Global;

  if (patch.caseSensitive !== undefined) {
    updates.push(configuration.update('caseSensitive', patch.caseSensitive, target));
  }
  if (patch.wholeWord !== undefined) {
    updates.push(configuration.update('wholeWord', patch.wholeWord, target));
  }
  if (patch.maxFileSize !== undefined) {
    updates.push(configuration.update('maxFileSize', patch.maxFileSize, target));
  }
  if (patch.includePatterns !== undefined) {
    updates.push(configuration.update('includePatterns', patch.includePatterns, target));
  }
  if (patch.ignorePatterns !== undefined) {
    updates.push(configuration.update('ignorePatterns', patch.ignorePatterns, target));
  }

  await Promise.all(updates);
}

function requireBoolean(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`${key} 必须是布尔值`);
  }
  return value;
}

function requirePositiveNumber(value: unknown, key: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${key} 必须是正数`);
  }
  return value;
}

function requireStringArray(value: unknown, key: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`${key} 必须是字符串数组`);
  }
  return value;
}
