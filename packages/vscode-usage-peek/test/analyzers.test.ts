import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findEmitEventAt, findEmitEventLocations, findFunctionDeclarationAt, findImportDeclarationRanges } from '../src/analyzers/typescriptAnalyzer';
import {
  findParentEmitListenerAt,
  findVueEmitEventAt,
  findVueEmitEventLocations,
  findVueFunctionDeclarationAt,
  findVueLookupTargetAt,
  indexVueFile,
  isVueComponentEntryAt,
  isComponentTagForImport,
} from '../src/analyzers/vueSfcAnalyzer';

const fixtureDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixture = (name: string): Promise<string> => readFile(path.join(fixtureDirectory, name), 'utf8');

function offsetOf(source: string, search: string, occurrence = 0): number {
  let offset = -1;
  for (let index = 0; index <= occurrence; index += 1) {
    offset = source.indexOf(search, offset + 1);
  }
  assert.notEqual(offset, -1, `Could not find ${search}`);
  return offset;
}

test('recognizes supported TypeScript function declaration names only', async () => {
  const source = await fixture('functions.ts');
  const cases = ['plainFunction', 'arrowFunction', 'expressionFunction', 'loadUser', 'refreshToken'];

  for (const name of cases) {
    const target = findFunctionDeclarationAt(source, 'functions.ts', offsetOf(source, name));
    assert.equal(target?.name, name);
  }

  const callOffset = offsetOf(source, 'plainFunction', 1);
  assert.equal(findFunctionDeclarationAt(source, 'functions.ts', callOffset), undefined);
});

test('records only import declaration ranges', () => {
  const source = "import { load } from './load'\nload()";
  const ranges = findImportDeclarationRanges(source, 'example.ts');

  assert.deepEqual(ranges.map((range) => source.slice(range.start, range.end)), ["import { load } from './load'"]);
});

test('recognizes defineEmits declarations and aliased static calls', async () => {
  const source = await fixture('UserForm.vue');
  const submitDeclaration = findVueEmitEventAt(source, offsetOf(source, 'submit:'));
  const submitCall = findVueEmitEventAt(source, offsetOf(source, "'submit'"));
  const refreshDeclaration = findVueEmitEventAt(source, offsetOf(source, "'refresh'"));
  const refreshCall = findVueEmitEventAt(source, offsetOf(source, "'refresh'", 1));
  const doubleQuoted = findEmitEventAt("const dispatch = defineEmits(['save']); dispatch(\"save\")", 'events.ts', 50);
  const dynamicSource = "const emit = defineEmits(['submit']); const eventName = 'submit'; emit(eventName)";
  const nestedArraySource = "const emit = defineEmits([['nested'], 'submit'])";
  const shadowedSource = `const emit = defineEmits(['submit']);
function handler() {
  function emit(event: string) {}
  emit('submit');
}`;
  const loopShadowedSource = `const emit = defineEmits(['submit']);
for (const emit of [() => {}]) {
  emit('submit');
}`;
  const shadowedMacroSource = `function use(defineEmits: (events: string[]) => (event: string) => void) {
  const emit = defineEmits(['submit']);
  emit('submit');
}`;
  const destructuredShadowedSource = `const emit = defineEmits(['submit']);
function handler({ emit }: { emit: (event: string) => void }) {
  emit('submit');
}`;
  const importedMacroSource = `import { defineEmits } from './runtime';
const emit = defineEmits(['submit']);
emit('submit');`;
  const nestedMacroSource = `function use() {
  const emit = defineEmits(['submit']);
  emit('submit');
}`;
  const importEqualsMacroSource = `import defineEmits = require('./runtime');
const emit = defineEmits(['submit']);
emit('submit');`;
  const namespaceMacroSource = `namespace defineEmits {}
const emit = defineEmits(['submit']);
emit('submit');`;

  assert.equal(submitDeclaration?.eventName, 'submit');
  assert.equal(submitCall?.eventName, 'submit');
  assert.equal(refreshDeclaration?.eventName, 'refresh');
  assert.equal(refreshCall?.eventName, 'refresh');
  assert.equal(doubleQuoted?.eventName, 'save');
  assert.equal(findEmitEventAt(dynamicSource, 'dynamic.ts', offsetOf(dynamicSource, 'eventName', 1)), undefined);
  assert.equal(findEmitEventAt(nestedArraySource, 'nested.ts', offsetOf(nestedArraySource, 'nested')), undefined);
  assert.equal(findEmitEventAt(shadowedSource, 'shadowed.ts', offsetOf(shadowedSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(loopShadowedSource, 'loop-shadowed.ts', offsetOf(loopShadowedSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(shadowedMacroSource, 'macro-shadowed.ts', offsetOf(shadowedMacroSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(destructuredShadowedSource, 'destructured-shadowed.ts', offsetOf(destructuredShadowedSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(importedMacroSource, 'imported-macro.ts', offsetOf(importedMacroSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(nestedMacroSource, 'nested-macro.ts', offsetOf(nestedMacroSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(importEqualsMacroSource, 'import-equals-macro.ts', offsetOf(importEqualsMacroSource, "'submit'", 1)), undefined);
  assert.equal(findEmitEventAt(namespaceMacroSource, 'namespace-macro.ts', offsetOf(namespaceMacroSource, "'submit'", 1)), undefined);
});

test('finds child emit declarations before calls for direct parent listener navigation', async () => {
  const source = await fixture('UserForm.vue');
  const submit = findVueEmitEventLocations(source, 'submit');
  const cancel = findVueEmitEventLocations(source, 'cancel');
  const refresh = findVueEmitEventLocations(source, 'refresh');
  const callOnlySource = "const emit = defineEmits(['declared']); emit('call-only')";
  const callOnly = findEmitEventLocations(callOnlySource, 'call-only.ts', 'call-only');
  const callSignatureSource = `const emit = defineEmits<{
  (event: 'signature-save'): void
}>()
emit('signature-save')`;
  const callSignature = findEmitEventLocations(callSignatureSource, 'call-signature.ts', 'signature-save');

  assert.equal(source.slice(submit.declarations[0].start, submit.declarations[0].end), 'submit');
  assert.equal(source.slice(submit.calls[0].start, submit.calls[0].end), 'submit');
  assert.equal(source.slice(cancel.declarations[0].start, cancel.declarations[0].end), 'cancel');
  assert.deepEqual(cancel.calls, []);
  assert.equal(source.slice(refresh.declarations[0].start, refresh.declarations[0].end), 'refresh');
  assert.equal(source.slice(refresh.calls[0].start, refresh.calls[0].end), 'refresh');
  assert.deepEqual(callOnly.declarations, []);
  assert.equal(callOnlySource.slice(callOnly.calls[0].start, callOnly.calls[0].end), 'call-only');
  assert.equal(callSignatureSource.slice(callSignature.declarations[0].start, callSignature.declarations[0].end), 'signature-save');
  assert.equal(callSignatureSource.slice(callSignature.calls[0].start, callSignature.calls[0].end), 'signature-save');
});

test('maps Vue script function positions to original file offsets', async () => {
  const source = await fixture('UserForm.vue');
  const offset = offsetOf(source, 'submitForm');
  const target = findVueFunctionDeclarationAt(source, offset);

  assert.equal(target?.name, 'submitForm');
  assert.equal(source.slice(target?.range.start, target?.range.end), 'submitForm');
});

test('recognizes component default-export and name entries', async () => {
  const source = await fixture('DefaultUserForm.vue');

  assert.equal(isVueComponentEntryAt(source, 'DefaultUserForm.vue', offsetOf(source, 'default')), true);
  assert.equal(isVueComponentEntryAt(source, 'DefaultUserForm.vue', offsetOf(source, 'DefaultUserForm')), true);
  assert.equal(isVueComponentEntryAt(source, 'DefaultUserForm.vue', offsetOf(source, 'template')), false);
});

test('recognizes script-setup component entries', async () => {
  const namedSource = await fixture('ScriptSetupUserForm.vue');
  const bareSource = await fixture('BareScriptSetupUserForm.vue');

  assert.equal(isVueComponentEntryAt(namedSource, 'ScriptSetupUserForm.vue', offsetOf(namedSource, 'CustomUserForm')), true);
  assert.equal(isVueComponentEntryAt(namedSource, 'ScriptSetupUserForm.vue', offsetOf(namedSource, 'defineOptions')), false);
  assert.equal(isVueComponentEntryAt(bareSource, 'BareScriptSetupUserForm.vue', offsetOf(bareSource, 'setup')), true);
  assert.equal(isVueComponentEntryAt(bareSource, 'BareScriptSetupUserForm.vue', offsetOf(bareSource, 'model')), false);
});

test('finds static parent listener targets only on imported child component tags', async () => {
  const source = await fixture('ParentForm.vue');
  const submit = findParentEmitListenerAt(source, offsetOf(source, '@submit') + 1);
  const cancel = findParentEmitListenerAt(source, offsetOf(source, 'v-on:cancel') + 'v-on:'.length);
  const refresh = findParentEmitListenerAt(source, offsetOf(source, '@refresh') + 1);
  const handler = findParentEmitListenerAt(source, offsetOf(source, 'handleSubmit'));

  assert.equal(submit?.eventName, 'submit');
  assert.equal(submit?.componentImport.localName, 'UserForm');
  assert.equal(cancel?.eventName, 'cancel');
  assert.equal(refresh?.eventName, 'refresh');
  assert.equal(handler, undefined);
});

test('does not treat native tags as a matching imported component listener', () => {
  const source = `<script setup lang="ts">
import Button from './Button.vue'
</script>
<template>
  <button @click="nativeClick" />
  <Button @activate="componentClick" />
</template>`;

  assert.equal(findParentEmitListenerAt(source, offsetOf(source, '@click') + 1), undefined);
  assert.equal(findParentEmitListenerAt(source, offsetOf(source, '@activate') + 1)?.eventName, 'activate');
});

test('indexes component imports, PascalCase and kebab-case tags, and event name ranges', async () => {
  const source = await fixture('ParentForm.vue');
  const index = indexVueFile(source);

  assert.deepEqual(index.imports.map((item) => item.localName), ['UserForm']);
  assert.deepEqual(index.componentTags.map((item) => item.name).filter((name) => name !== 'template'), ['UserForm', 'user-form']);
  assert.deepEqual(index.emitListeners.map((item) => item.eventName), ['submit', 'cancel', 'refresh']);
  assert.equal('source' in index, false);
  assert.equal(source.slice(index.emitListeners[0].range.start, index.emitListeners[0].range.end), 'submit');
  assert.equal(source.slice(index.emitListeners[1].range.start, index.emitListeners[1].range.end), 'cancel');
  assert.equal(isComponentTagForImport('UserForm', 'user-form'), true);
  assert.equal(isComponentTagForImport('UnrelatedForm', 'UserForm'), false);
});

test('finds Vue targets with one shared SFC parse', async () => {
  const userForm = await fixture('UserForm.vue');
  const parentForm = await fixture('ParentForm.vue');
  const defaultForm = await fixture('DefaultUserForm.vue');
  const options = { emitsEnabled: true, functionsEnabled: true, componentsEnabled: true };

  assert.equal(findVueLookupTargetAt(userForm, offsetOf(userForm, "'submit'"), options).emitEvent?.eventName, 'submit');
  assert.equal(findVueLookupTargetAt(userForm, offsetOf(userForm, 'submitForm'), options).function?.name, 'submitForm');
  assert.equal(findVueLookupTargetAt(parentForm, offsetOf(parentForm, '@submit') + 1, options).parentListener?.eventName, 'submit');
  assert.equal(findVueLookupTargetAt(defaultForm, offsetOf(defaultForm, 'default'), options).componentEntry, true);
});
