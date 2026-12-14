const test = require('node:test');
const assert = require('node:assert/strict');

const {
  listWorkspaceFolderPaths
} = require('../src/core/workspaceTracking');

test('listWorkspaceFolderPaths returns unique folder fsPaths in order', () => {
  const paths = listWorkspaceFolderPaths([
    { uri: { fsPath: 'F:/repo/main' } },
    { uri: { fsPath: 'F:/repo/main' } },
    { uri: { fsPath: 'F:/repo/other' } },
    { uri: { fsPath: '' } },
    {}
  ]);

  assert.deepEqual(paths, ['F:/repo/main', 'F:/repo/other']);
});
