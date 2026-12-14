import assert from 'node:assert/strict';
import test from 'node:test';
import { runSafely } from '../src/utils/safeAction';

test('logs command failures instead of rejecting', async () => {
  const entries: Array<{ message: string; error: unknown }> = [];
  const logger = { error: (message: string, error: unknown) => entries.push({ message, error }) };

  await assert.doesNotReject(runSafely(logger, 'Show usages', async () => {
    throw new Error('reference provider unavailable');
  }));

  assert.equal(entries.length, 1);
  assert.equal(entries[0].message, 'Show usages failed.');
  assert.equal((entries[0].error as Error).message, 'reference provider unavailable');
});
