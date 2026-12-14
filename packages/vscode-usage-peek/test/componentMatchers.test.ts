import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { indexVueFile, isComponentTagForImport } from '../src/analyzers/vueSfcAnalyzer';
import { matchingComponentTags, matchingEmitListeners } from '../src/services/componentMatchers';

const fixtureDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('matches imported PascalCase/kebab-case tags and listeners on the same element only', async () => {
  const source = await readFile(path.join(fixtureDirectory, 'ParentForm.vue'), 'utf8');
  const index = indexVueFile(source);
  const imported = index.imports[0];
  const tags = matchingComponentTags(index.componentTags, imported);

  assert.deepEqual(tags.map((tag) => tag.name), ['UserForm', 'user-form']);
  assert.deepEqual(matchingEmitListeners(index.emitListeners, 'submit', tags[0].elementRange).map((item) => item.eventName), ['submit']);
  assert.deepEqual(matchingEmitListeners(index.emitListeners, 'submit', tags[1].elementRange), []);
  assert.deepEqual(matchingEmitListeners(index.emitListeners, 'refresh', tags[1].elementRange).map((item) => item.eventName), ['refresh']);
});

test('does not treat native lowercase tags as imports with the same normalized name', () => {
  assert.equal(isComponentTagForImport('Button', 'Button'), true);
  assert.equal(isComponentTagForImport('ui-button', 'Button'), false);
  assert.equal(isComponentTagForImport('button', 'Button'), false);
});
