import test from 'node:test';
import assert from 'node:assert/strict';

import { isTranslationProvider, resolveTranslationSettings } from '../src/infrastructure/translation/settings';

const base = {
  deepseekApiKey: 'deep-key',
  deepseekModel: 'deep-model',
  openRouterApiKey: 'open-key',
  openRouterModel: 'open-model'
};

test('resolves provider-specific credentials with openrouter support', () => {
  assert.deepEqual(
    resolveTranslationSettings({ ...base, translationProvider: 'openrouter' }),
    { provider: 'openrouter', apiKey: 'open-key', model: 'open-model' }
  );
  assert.deepEqual(
    resolveTranslationSettings({ ...base, translationProvider: 'deepseek' }),
    { provider: 'deepseek', apiKey: 'deep-key', model: 'deep-model' }
  );
  assert.deepEqual(
    resolveTranslationSettings({ ...base, translationProvider: 'machine' }),
    { provider: 'machine', apiKey: '', model: '' }
  );
});

test('recognizes only supported providers', () => {
  assert.equal(isTranslationProvider('deepseek'), true);
  assert.equal(isTranslationProvider('gemini'), false);
});
