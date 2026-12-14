import assert from 'node:assert/strict';
import test from 'node:test';
import { registerSafeCommands } from '../src/utils/safeCommands';

test('五个命令分别调用对应处理器，失败时记录原始异常且不向外抛出', async () => {
  const callbacks = new Map<string, () => Promise<void>>();
  const errors: unknown[] = [];
  const failures = {
    showUsages: new Error('usages'),
    showComponentUsages: new Error('components'),
    showEmitListeners: new Error('emits'),
    clearCache: new Error('cache'),
    openLogs: new Error('logs'),
  };
  const registered = registerSafeCommands(
    { registerCommand: (command, callback) => {
      callbacks.set(command, callback);
      return command;
    } },
    { error: (_, error) => errors.push(error) },
    {
      showUsages: async () => { throw failures.showUsages; },
      showComponentUsages: async () => { throw failures.showComponentUsages; },
      showEmitListeners: async () => { throw failures.showEmitListeners; },
      clearCache: async () => { throw failures.clearCache; },
      openLogs: async () => { throw failures.openLogs; },
    },
  );

  assert.equal(registered.length, 5);
  for (const [name, failure] of Object.entries(failures)) {
    const command = `usagePeek.${name}`;
    const callback = callbacks.get(command);
    assert.ok(callback, command);
    await assert.doesNotReject(callback());
    assert.equal(errors.length, 1, command);
    assert.equal(errors.pop(), failure, command);
  }
});
