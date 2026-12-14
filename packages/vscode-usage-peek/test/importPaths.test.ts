import assert from 'node:assert/strict';
import * as path from 'node:path';
import test from 'node:test';
import { importSourceBases, moduleFileCandidates, moduleSourcePath } from '../src/utils/importPaths';
import type { PathMapping } from '../src/utils/tsconfig';

const workspacePath = path.resolve(path.sep, 'workspace');
const importerPath = path.join(workspacePath, 'src', 'views', 'Home.vue');
const mappings: PathMapping[] = [{
  pattern: '#icons/*',
  targets: ['src/icons/*'],
  baseUrl: workspacePath,
}];

test('builds relative, @ alias, and tsconfig import source bases', () => {
  assert.deepEqual(
    importSourceBases(importerPath, workspacePath, '../icons/logo.svg?url', mappings),
    [path.join(workspacePath, 'src', 'icons', 'logo.svg')],
  );
  assert.deepEqual(
    importSourceBases(importerPath, workspacePath, '@/icons', mappings),
    [path.join(workspacePath, 'src', 'icons')],
  );
  assert.deepEqual(
    importSourceBases(importerPath, workspacePath, '#icons/AdvantageKeyIcon.svg', mappings),
    [path.join(workspacePath, 'src', 'icons', 'AdvantageKeyIcon.svg')],
  );
});

test('keeps explicit extensions and expands extensionless module candidates', () => {
  const basePath = path.join(workspacePath, 'src', 'icons');

  assert.equal(moduleSourcePath('./logo.svg?raw'), './logo.svg');
  assert.deepEqual(moduleFileCandidates(path.join(basePath, 'logo.svg'), ['.ts']), [path.join(basePath, 'logo.svg')]);
  assert.deepEqual(moduleFileCandidates(basePath, ['.ts', '.vue']), [
    `${basePath}.ts`,
    path.join(basePath, 'index.ts'),
    `${basePath}.vue`,
    path.join(basePath, 'index.vue'),
  ]);
});
