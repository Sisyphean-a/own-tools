import test from 'node:test';
import assert from 'node:assert/strict';
import type { Uri } from 'vscode';

import { parseLogUri, translationCacheKey } from '../src/presentation/logUri';

function uri(path: string): Uri {
  return { path } as Uri;
}

test('parses stealth log paths and strips the log suffix', () => {
  assert.deepEqual(parseLogUri(uri('/r/programming/abc123.log')), {
    subreddit: 'programming',
    postId: 'abc123'
  });
  assert.equal(translationCacheKey('abc123'), 'trans:abc123');
});

test('rejects malformed or unsafe log paths', () => {
  assert.equal(parseLogUri(uri('/r/programming/abc123')), null);
  assert.equal(parseLogUri(uri('/r/programming/../abc.log')), null);
  assert.equal(parseLogUri(uri('/x/programming/abc.log')), null);
  assert.equal(parseLogUri(uri('/r/programming/abc/extra.log')), null);
});
