import assert from 'node:assert/strict';
import test from 'node:test';
import { findChildEmitTargetRanges } from '../src/services/directEmitNavigation';

test('prefers child defineEmits declarations over matching emit calls', () => {
  const source = `<script setup lang="ts">
const emit = defineEmits<{ (event: 'save'): void }>()
emit('save')
</script>`;
  const targets = findChildEmitTargetRanges(source, 'save');

  assert.equal(targets.length, 1);
  assert.equal(source.slice(targets[0].start, targets[0].end), 'save');
  assert.equal(targets[0].start, source.indexOf("'save'") + 1);
});

test('falls back to child emit calls when no declaration exists', () => {
  const source = `<script setup lang="ts">
const emit = defineEmits(['declared'])
emit('call-only')
</script>`;
  const targets = findChildEmitTargetRanges(source, 'call-only');

  assert.equal(targets.length, 1);
  assert.equal(source.slice(targets[0].start, targets[0].end), 'call-only');
  assert.equal(targets[0].start, source.lastIndexOf("'call-only'") + 1);
});
