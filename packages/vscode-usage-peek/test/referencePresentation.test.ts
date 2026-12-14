import assert from 'node:assert/strict';
import test from 'node:test';
import { presentDefinitionLocations } from '../src/utils/referencePresentation';

test('uses native references for a single definition result when peek is configured', async () => {
  const onlyResult = { uri: 'file:///component.vue', range: '1:1' };
  const calls: unknown[][] = [];

  const result = await presentDefinitionLocations([onlyResult], 'peek', async (locations) => {
    calls.push([...locations]);
  });

  assert.deepEqual(calls, [[onlyResult]]);
  assert.deepEqual(result, []);
});

test('returns normal locations for goto, multiple results, and no result', async () => {
  const results = [{ id: 1 }, { id: 2 }];
  let calls = 0;
  const showReferences = async (): Promise<void> => { calls += 1; };

  assert.deepEqual(await presentDefinitionLocations([results[0]], 'goto', showReferences), [results[0]]);
  assert.deepEqual(await presentDefinitionLocations(results, 'peek', showReferences), results);
  assert.equal(await presentDefinitionLocations(undefined, 'peek', showReferences), undefined);
  assert.equal(calls, 0);
});
