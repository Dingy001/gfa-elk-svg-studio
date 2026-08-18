import assert from 'node:assert/strict';
import test from 'node:test';
import { dot, length, normalize, perpendicular } from '../src/geometry/vector.js';

test('vector normalization is finite and falls back for zero vectors', () => {
  assert.deepEqual(normalize({ x: 0, y: 0 }), { x: 1, y: 0 });
  assert.deepEqual(normalize({ x: Number.NaN, y: 2 }), { x: 1, y: 0 });
});

test('tangent and normal are orthogonal unit vectors', () => {
  const tangent = normalize({ x: 7, y: -3 });
  const normal = normalize(perpendicular(tangent));
  assert.ok(Math.abs(dot(tangent, normal)) < 1e-9);
  assert.ok(Math.abs(length(tangent) - 1) < 1e-9);
  assert.ok(Math.abs(length(normal) - 1) < 1e-9);
});
