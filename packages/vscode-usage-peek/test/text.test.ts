import assert from 'node:assert/strict';
import test from 'node:test';
import { lineAndCharacterAtLineStarts, lineStartOffsets, offsetAtLineAndCharacter } from '../src/utils/text';

test('converts offsets using compact line starts', () => {
  const starts = lineStartOffsets('first\nsecond\nthird');

  assert.deepEqual([...starts], [0, 6, 13]);
  assert.deepEqual(lineAndCharacterAtLineStarts(starts, 0), { line: 0, character: 0 });
  assert.deepEqual(lineAndCharacterAtLineStarts(starts, 9), { line: 1, character: 3 });
  assert.deepEqual(lineAndCharacterAtLineStarts(starts, 18), { line: 2, character: 5 });
  assert.equal(offsetAtLineAndCharacter(starts, 1, 3), 9);
});
