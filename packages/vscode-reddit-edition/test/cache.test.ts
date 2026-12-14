import test from 'node:test';
import assert from 'node:assert/strict';
import type { Memento } from 'vscode';

import { CacheManager } from '../src/infrastructure/utils/cache';

class MemoryMemento {
  private readonly values = new Map<string, unknown>();

  keys(): readonly string[] {
    return Array.from(this.values.keys());
  }

  get<T>(key: string, defaultValue?: T): T | undefined {
    return (this.values.has(key) ? this.values.get(key) : defaultValue) as T | undefined;
  }

  async update(key: string, value: unknown): Promise<void> {
    if (value === undefined) {
      this.values.delete(key);
    } else {
      this.values.set(key, value);
    }
  }
}

test('stores typed entries and expires them by duration', async () => {
  const storage = new MemoryMemento();
  const cache = new CacheManager(storage as unknown as Memento, 0);
  await cache.set('entry', { value: 1 });

  await new Promise((resolve) => setTimeout(resolve, 2));
  assert.equal(await cache.get('entry'), null);

  cache.updateDuration(60);
  await cache.set('entry', { value: 2 });
  assert.deepEqual(await cache.get('entry'), { value: 2 });
});

test('clears only managed keys and reports how many were removed', async () => {
  const storage = new MemoryMemento();
  const cache = new CacheManager(storage as unknown as Memento, 30);
  await cache.set('a', 1);
  await cache.set('b', 2);
  await storage.update('unmanaged', 'keep');

  assert.equal(await cache.clear(), 2);
  assert.equal(storage.get('unmanaged'), 'keep');
  assert.equal(await cache.get('a'), null);
});

test('deletes a managed key and keeps the tracker consistent', async () => {
  const storage = new MemoryMemento();
  const cache = new CacheManager(storage as unknown as Memento, 30);
  await cache.set('a', 1);
  await cache.delete('a');

  assert.equal(await cache.get('a'), null);
  assert.deepEqual(storage.get<string[]>('__managed_keys__', []) ?? [], []);
});
