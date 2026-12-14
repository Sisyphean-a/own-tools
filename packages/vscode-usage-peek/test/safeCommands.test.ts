import assert from 'node:assert/strict';
import test from 'node:test';
import { registerSafeCommands } from '../src/utils/safeCommands';

test('registers all five commands and logs every command failure without rejecting', async () => {
  const callbacks = new Map<string, () => Promise<void>>();
  const errors: string[] = [];
  const registered = registerSafeCommands(
    { registerCommand: (command, callback) => {
      callbacks.set(command, callback);
      return command;
    } },
    { error: (message) => errors.push(message) },
    {
      showUsages: async () => { throw new Error('show usages'); },
      showComponentUsages: async () => { throw new Error('components'); },
      showEmitListeners: async () => { throw new Error('emits'); },
      clearCache: async () => { throw new Error('cache'); },
      openLogs: async () => { throw new Error('logs'); },
    },
  );

  assert.deepEqual(registered, [
    'usagePeek.showUsages',
    'usagePeek.showComponentUsages',
    'usagePeek.showEmitListeners',
    'usagePeek.clearCache',
    'usagePeek.openLogs',
  ]);
  await Promise.all([...callbacks.values()].map((callback) => assert.doesNotReject(callback())));
  assert.deepEqual(errors, [
    'Show usages failed.',
    'Show component usages failed.',
    'Show emit listeners failed.',
    'Clear cache failed.',
    'Open logs failed.',
  ]);
});
