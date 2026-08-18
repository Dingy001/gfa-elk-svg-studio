import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSegmentDepth } from '../src/core/depth.js';

test('depth uses DP before count tags', () => {
  assert.deepEqual(resolveSegmentDepth({ length: 10, tags: { DP: 7.5, KC: 100 } }), { depth: 7.5, sourceTag: 'DP' });
});

test('count tags are divided by length in KC, RC, FC order', () => {
  assert.deepEqual(resolveSegmentDepth({ length: 10, tags: { KC: 100, RC: 50 } }), { depth: 10, sourceTag: 'KC' });
  assert.deepEqual(resolveSegmentDepth({ length: 10, tags: { RC: 50 } }), { depth: 5, sourceTag: 'RC' });
  assert.deepEqual(resolveSegmentDepth({ length: 10, tags: { FC: 25 } }), { depth: 2.5, sourceTag: 'FC' });
});

test('missing data and zero length fall back safely', () => {
  assert.deepEqual(resolveSegmentDepth({ length: 0, tags: { KC: 100 } }), { depth: 1, sourceTag: 'KC' });
  assert.deepEqual(resolveSegmentDepth({ length: 100, tags: {} }), { depth: 1, sourceTag: null });
});
