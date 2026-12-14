import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { matchingPathMappings, readPathMappings } from '../src/utils/tsconfig';

test('resolves inherited tsconfig path mappings and wildcard targets', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'usage-peek-tsconfig-'));
  try {
    await writeFile(path.join(directory, 'tsconfig.base.json'), JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: {
          '@/*': ['src/*'],
          '#components/*': ['src/components/*'],
        },
      },
    }));
    await writeFile(path.join(directory, 'tsconfig.json'), JSON.stringify({ extends: './tsconfig.base.json' }));

    const mappings = readPathMappings(path.join(directory, 'tsconfig.json'));
    assert.deepEqual(
      matchingPathMappings('@/components/UserForm', mappings),
      [path.join(directory, 'src/components/UserForm')],
    );
    assert.deepEqual(
      matchingPathMappings('#components/UserForm', mappings),
      [path.join(directory, 'src/components/UserForm')],
    );
    assert.deepEqual(matchingPathMappings('unmatched/value', mappings), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
