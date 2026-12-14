// @ts-nocheck
// node:test 直接执行本文件，不参与扩展的 tsc 编译。
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const workspaceRoot = path.resolve('/workspace');
let workspaceFolders = [{ uri: { fsPath: workspaceRoot } }];

const vscode = {
  env: { appRoot: '' },
  workspace: {
    get workspaceFolders() {
      return workspaceFolders;
    },
    asRelativePath: (filePath) => path.relative(workspaceRoot, filePath).replace(/\\/g, '/')
  }
};

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'vscode') {
    return vscode;
  }
  return originalLoad.call(this, request, ...rest);
};

const { SearchService } = require('../out/search/searchService');

const config = {
  ignorePatterns: ['**/dist/**'],
  includePatterns: ['**/*.ts'],
  caseSensitive: false,
  wholeWord: false,
  maxFileSizeKb: 1024
};

function dependencies(overrides = {}) {
  const calls = { scanned: [], collected: 0, ripgrep: 0 };
  return {
    calls,
    value: {
      readConfig: () => config,
      searchRipgrep: async () => {
        calls.ripgrep++;
        return { status: 'unavailable' };
      },
      collectWorkspaceFiles: async () => {
        calls.collected++;
        return [{ fsPath: path.join(workspaceRoot, 'src', 'fallback.ts') }];
      },
      scanFiles: async (files) => {
        calls.scanned = files;
        return files.map((filePath) => ({ relativePath: path.basename(filePath) }));
      },
      ...overrides
    }
  };
}

function token(cancelled = false) {
  return { isCancellationRequested: cancelled };
}

function progress() {
  const messages = [];
  return { messages, report: (message) => messages.push(message) };
}

beforeEach(() => {
  workspaceFolders = [{ uri: { fsPath: workspaceRoot } }];
});

test('uses ripgrep candidates, filters ignored paths, and sorts results', async () => {
  const { calls, value } = dependencies({
    searchRipgrep: async () => ({
      status: 'ok',
      files: [
        path.join(workspaceRoot, 'src', 'b.ts'),
        path.join(workspaceRoot, 'dist', 'ignored.ts'),
        path.join(workspaceRoot, 'src', 'a.ts')
      ]
    }),
    scanFiles: async (files) => {
      calls.scanned = files;
      return files.map((filePath) => ({ relativePath: path.basename(filePath) })).reverse();
    }
  });

  const results = await new SearchService(undefined, value).search(
    ['alpha', 'beta'],
    progress(),
    token()
  );

  assert.deepEqual(calls.scanned, [
    path.join(workspaceRoot, 'src', 'b.ts'),
    path.join(workspaceRoot, 'src', 'a.ts')
  ]);
  assert.deepEqual(results.map((result) => result.relativePath), ['a.ts', 'b.ts']);
});

test('falls back to workspace enumeration when ripgrep is unavailable', async () => {
  const { calls, value } = dependencies();
  const reporter = progress();

  await new SearchService(undefined, value).search(['alpha'], reporter, token());

  assert.equal(calls.ripgrep, 1);
  assert.equal(calls.collected, 1);
  assert.deepEqual(calls.scanned, [path.join(workspaceRoot, 'src', 'fallback.ts')]);
  assert.ok(reporter.messages.some((message) => message.includes('JavaScript 搜索')));
});

test('stops without scanning when ripgrep is cancelled', async () => {
  const { calls, value } = dependencies({
    searchRipgrep: async () => ({ status: 'cancelled' })
  });

  const results = await new SearchService(undefined, value).search(
    ['alpha'],
    progress(),
    token()
  );

  assert.deepEqual(results, []);
  assert.equal(calls.collected, 0);
  assert.deepEqual(calls.scanned, []);
});

test('rejects searches without a workspace folder', async () => {
  workspaceFolders = [];
  const { value } = dependencies();

  await assert.rejects(
    () => new SearchService(undefined, value).search(['alpha'], progress(), token()),
    /没有打开的工作区文件夹/
  );
});
