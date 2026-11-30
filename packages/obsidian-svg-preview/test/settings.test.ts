import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, normalizeMaxHeight, normalizeSettings } from '../src/settings';

test('缺省设置补齐缺失字段', () => {
	assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
	assert.deepEqual(normalizeSettings({ checkerboard: false }), { ...DEFAULT_SETTINGS, checkerboard: false });
});

test('展示高度限制在 20–100 之间', () => {
	assert.equal(normalizeMaxHeight(60), 60);
	assert.equal(normalizeMaxHeight(5), 20);
	assert.equal(normalizeMaxHeight(400), 100);
	assert.equal(normalizeMaxHeight('75'), 75);
	assert.equal(normalizeMaxHeight('abc'), 60);
	assert.equal(normalizeMaxHeight(undefined), 60);
});
