const test = require('node:test');
const assert = require('node:assert/strict');

const { createPathNormalizer } = require('../src/core/pathKey');

test('createPathNormalizer lowercases and unifies separators when case-sensitive is disabled', () => {
  const normalizer = createPathNormalizer({ caseSensitive: false });
  assert.equal(normalizer.normalize('F:/Repo/Main\\Src/A.js'), 'f:/repo/main/src/a.js');
});

test('createPathNormalizer preserves case when case-sensitive is enabled', () => {
  const normalizer = createPathNormalizer({ caseSensitive: true });
  assert.equal(normalizer.normalize('F:/Repo/Main\\Src/A.js'), 'F:/Repo/Main/Src/A.js');
});
