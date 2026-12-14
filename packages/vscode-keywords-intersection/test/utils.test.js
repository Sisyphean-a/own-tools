const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'keywords-intersection-'));
let settings = {};

const vscode = {
  workspace: {
    workspaceFolders: [{ uri: { fsPath: workspaceRoot } }],
    getConfiguration: () => ({
      get: (key, fallback) => (key in settings ? settings[key] : fallback)
    }),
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

const { containsAllKeywords, shouldIgnoreFile } = require('../out/utils');

function writeFile(name, content) {
  const filePath = path.join(workspaceRoot, name);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
  return filePath;
}

function search(filePath, keywords) {
  return containsAllKeywords(filePath, keywords, settings.caseSensitive, settings.wholeWord);
}

after(() => {
  Module._load = originalLoad;
  fs.rmSync(workspaceRoot, { recursive: true, force: true });
});

test('requires every keyword before returning a result', async () => {
  settings = { maxFileSize: 1024, caseSensitive: false, wholeWord: false };
  const filePath = writeFile('intersection.txt', 'alpha beta gamma');

  const match = await search(filePath, ['alpha', 'beta']);
  assert.equal(match?.relativePath, 'intersection.txt');
  assert.deepEqual(match?.matches.map((item) => item.keyword), ['alpha', 'beta']);
  assert.equal(await search(filePath, ['alpha', 'delta']), null);
});

test('honors case sensitivity and whole-word matching', async () => {
  settings = { maxFileSize: 1024, caseSensitive: true, wholeWord: false };
  const caseFile = writeFile('case.txt', 'Alpha beta');
  assert.equal(await search(caseFile, ['alpha']), null);
  settings.caseSensitive = false;
  assert.ok(await search(caseFile, ['alpha']));

  settings = { maxFileSize: 1024, caseSensitive: false, wholeWord: true };
  const wordFile = writeFile('word.txt', 'concatenate');
  assert.equal(await search(wordFile, ['cat']), null);
  settings.wholeWord = false;
  assert.ok(await search(wordFile, ['cat']));
});

test('skips files above the configured size limit', async () => {
  const filePath = writeFile('large.txt', 'a'.repeat(2048));
  settings = { maxFileSize: 1, caseSensitive: false, wholeWord: false };
  assert.equal(await search(filePath, ['a']), null);
  settings.maxFileSize = 1024;
  assert.ok(await search(filePath, ['a']));
});

test('applies glob ignore patterns to relative paths', () => {
  settings = { ignorePatterns: ['**/*.min.js', '**/node_modules/**'] };
  assert.equal(shouldIgnoreFile(path.join(workspaceRoot, 'dist', 'app.min.js'), settings.ignorePatterns), true);
  assert.equal(shouldIgnoreFile(path.join(workspaceRoot, 'repo', 'node_modules', 'a.js'), settings.ignorePatterns), true);
  assert.equal(shouldIgnoreFile(path.join(workspaceRoot, 'src', 'app.js'), settings.ignorePatterns), false);
});
