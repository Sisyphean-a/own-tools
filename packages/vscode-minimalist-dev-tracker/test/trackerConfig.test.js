const test = require('node:test');
const assert = require('node:assert/strict');

const { createTrackerConfigReader } = require('../src/core/trackerConfig');

function createMockVscode(overrides = {}) {
  return {
    workspace: {
      getConfiguration: (section) => {
        assert.equal(section, 'minimalTracker');
        return {
          get: (key, fallback) => {
            if (Object.prototype.hasOwnProperty.call(overrides, key)) {
              return overrides[key];
            }
            return fallback;
          }
        };
      }
    }
  };
}

test('tracker config reader validates shared storage path type', () => {
  const reader = createTrackerConfigReader(createMockVscode({
    sharedStoragePath: 42
  }));

  assert.throws(() => reader.getSharedStoragePath(), /must be a string/);
});
