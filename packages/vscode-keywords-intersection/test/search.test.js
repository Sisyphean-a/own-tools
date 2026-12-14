// @ts-nocheck
// node:test 直接执行本文件，不参与扩展的 tsc 编译。
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'keywords-intersection-'));
const vscode = {
  env: { appRoot: '' },
  workspace: {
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

const { findKeywordPositions } = require('../out/search/matcher');
const { isIgnoredPath } = require('../out/search/glob');
const { buildFilePreview, highlightContent } = require('../out/search/preview');
const { scanFile } = require('../out/search/fileScanner');
const { buildRipgrepArgs } = require('../out/search/ripgrep');
const { validateConfigDto } = require('../out/config');

const baseConfig = {
  ignorePatterns: [],
  includePatterns: ['**/*.txt'],
  caseSensitive: false,
  wholeWord: false,
  maxFileSizeKb: 1024
};

function writeFile(name, content) {
  const filePath = path.join(workspaceRoot, name);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  return filePath;
}

function scan(filePath, keywords, overrides = {}) {
  return scanFile(
    filePath,
    keywords,
    { ...baseConfig, ...overrides },
    (value) => path.relative(workspaceRoot, value).replace(/\\/g, '/'),
    () => undefined
  );
}

after(() => {
  Module._load = originalLoad;
  fs.rmSync(workspaceRoot, { recursive: true, force: true });
});

test('finds every occurrence with 1-based positions', () => {
  const positions = findKeywordPositions(
    ['alpha ALPHA', 'beta alpha'],
    'alpha',
    { caseSensitive: false, wholeWord: false }
  );

  assert.deepEqual(positions.map((item) => [item.line, item.column]), [
    [1, 1],
    [1, 7],
    [2, 6]
  ]);
});

test('honors case sensitivity and whole-word matching', () => {
  const lines = ['Alpha cat concatenate'];
  assert.equal(findKeywordPositions(lines, 'alpha', { caseSensitive: true, wholeWord: false }).length, 0);
  assert.equal(findKeywordPositions(lines, 'alpha', { caseSensitive: false, wholeWord: false }).length, 1);
  assert.equal(findKeywordPositions(lines, 'cat', { caseSensitive: false, wholeWord: true }).length, 1);
});

test('compiles glob patterns for root and nested paths', () => {
  assert.equal(isIgnoredPath('app.min.js', ['**/*.min.js']), true);
  assert.equal(isIgnoredPath('dist/app.min.js', ['**/*.min.js']), true);
  assert.equal(isIgnoredPath('node_modules/a.js', ['**/node_modules/**']), true);
  assert.equal(isIgnoredPath('repo/node_modules/a.js', ['**/node_modules/**']), true);
  assert.equal(isIgnoredPath('src/app.js', ['**/node_modules/**']), false);
  assert.equal(isIgnoredPath('src/a1.js', ['src/a?.js']), true);
});

test('escapes file content before adding keyword markup', () => {
  const html = highlightContent('<script>alert("x")</script> alpha', ['alpha'], false);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('<mark class="keyword-0">alpha</mark>'));
});

test('builds preview snippets with escaped highlighted content', () => {
  const lines = ['<b>alpha</b>', 'beta', 'gamma alpha'];
  const preview = buildFilePreview(
    lines,
    [
      { keyword: 'alpha', positions: [{ line: 1, column: 4, lineText: '<b>alpha</b>' }, { line: 3, column: 7, lineText: 'gamma alpha' }] },
      { keyword: 'beta', positions: [{ line: 2, column: 1, lineText: 'beta' }] }
    ],
    ['alpha', 'beta'],
    false
  );

  assert.equal(preview.snippets.length, 1);
  assert.ok(preview.snippets[0].highlightedContent.includes('&lt;b&gt;'));
  assert.deepEqual(preview.snippets[0].matchedKeywords.sort(), ['alpha', 'beta']);
});

test('requires every keyword, relative path, and configured size limit', async () => {
  const filePath = writeFile('intersection.txt', '\uFEFFalpha beta\r\ngamma');
  const match = await scan(filePath, ['alpha', 'beta']);
  assert.equal(match?.relativePath, 'intersection.txt');
  assert.deepEqual(match?.matches.map((item) => item.keyword), ['alpha', 'beta']);
  assert.equal(await scan(filePath, ['alpha', 'delta']), null);

  const largePath = writeFile('large.txt', 'a'.repeat(4096));
  assert.equal(await scan(largePath, ['a'], { maxFileSizeKb: 1 }), null);
  assert.ok(await scan(largePath, ['a']));
});

test('validates webview config updates', () => {
  assert.deepEqual(validateConfigDto({ caseSensitive: true, maxFileSize: 10 }), {
    caseSensitive: true,
    maxFileSize: 10
  });
  assert.throws(() => validateConfigDto({ caseSensitive: 'yes' }), /布尔值/);
  assert.throws(() => validateConfigDto({ maxFileSize: 0 }), /正数/);
  assert.throws(() => validateConfigDto({ includePatterns: [1] }), /字符串数组/);
  assert.throws(() => validateConfigDto(null), /配置格式无效/);
});

test('builds literal ripgrep arguments with globs isolated from the pattern', () => {
  const args = buildRipgrepArgs('-alpha', workspaceRoot, {
    ...baseConfig,
    ignorePatterns: ['**/dist/**'],
    includePatterns: ['**/*.ts']
  });

  assert.ok(args.includes('--fixed-strings'));
  assert.ok(args.includes('--ignore-case'));
  assert.deepEqual(args.slice(-3), ['--', '-alpha', workspaceRoot]);
  assert.ok(args.includes('!**/dist/**'));
  assert.ok(args.includes('**/*.ts'));
});
