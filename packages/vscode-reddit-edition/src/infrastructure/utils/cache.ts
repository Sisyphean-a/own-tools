import type { Memento } from 'vscode';

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const KEYS_TRACKER = '__managed_keys__';

/**
 * 受管键缓存：只清除自己写入的键，时长可在运行时更新。
 * 存储写入全部等待完成，避免配置或清理命令先返回、缓存后落盘。
 */
export class CacheManager {
  constructor(
    private readonly storage: Memento,
    private durationMinutes: number
  ) {}

  updateDuration(durationMinutes: number): void {
    this.durationMinutes = durationMinutes;
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.storage.get<CacheEntry<T>>(key);
    if (!entry) {
      return null;
    }

    if (Date.now() - entry.timestamp > this.durationMinutes * 60 * 1000) {
      await this.delete(key);
      return null;
    }

    return entry.data;
  }

  async set<T>(key: string, data: T): Promise<void> {
    const entry: CacheEntry<T> = {
      data,
      timestamp: Date.now()
    };
    await this.storage.update(key, entry);
    await this.addKeyToTracker(key);
  }

  async delete(key: string): Promise<void> {
    await this.storage.update(key, undefined);
    await this.removeKeyFromTracker(key);
  }

  async clear(): Promise<number> {
    const keys = this.storage.get<string[]>(KEYS_TRACKER, []) ?? [];
    for (const key of keys) {
      await this.storage.update(key, undefined);
    }
    await this.storage.update(KEYS_TRACKER, undefined);
    return keys.length;
  }

  private async addKeyToTracker(key: string): Promise<void> {
    const keys = this.storage.get<string[]>(KEYS_TRACKER, []) ?? [];
    if (!keys.includes(key)) {
      await this.storage.update(KEYS_TRACKER, [...keys, key]);
    }
  }

  private async removeKeyFromTracker(key: string): Promise<void> {
    const keys = this.storage.get<string[]>(KEYS_TRACKER, []) ?? [];
    if (keys.includes(key)) {
      await this.storage.update(KEYS_TRACKER, keys.filter((item) => item !== key));
    }
  }
}
