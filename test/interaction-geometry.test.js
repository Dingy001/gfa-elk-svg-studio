import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDraggedEdgeGeometry } from '../public/interaction-geometry.js';

test('moving a node translates its attached endpoint and adjacent control point', () => {
  const edge = { p0: { x: 0, y: 0 }, p1: { x: 10, y: 0 }, p2: { x: 20, y: 0 }, p3: { x: 30, y: 0 } };
  const moved = buildDraggedEdgeGeometry(edge, { x: 4, y: 5 }, { x: -2, y: 3 });
  assert.deepEqual(moved.p0, { x: 4, y: 5 });
  assert.deepEqual(moved.p1, { x: 14, y: 5 });
  assert.deepEqual(moved.p2, { x: 18, y: 3 });
  assert.deepEqual(moved.p3, { x: 28, y: 3 });
});

test('dragging an edge reshapes controls without detaching endpoints', () => {
  const edge = { p0: { x: 0, y: 0 }, p1: { x: 10, y: 0 }, p2: { x: 20, y: 0 }, p3: { x: 30, y: 0 } };
  const moved = buildDraggedEdgeGeometry(edge, undefined, undefined, { x: 0, y: 12 });
  assert.deepEqual(moved.p0, edge.p0);
  assert.deepEqual(moved.p3, edge.p3);
  assert.deepEqual(moved.p1, { x: 10, y: 12 });
  assert.deepEqual(moved.p2, { x: 20, y: 12 });
  assert.match(moved.path, /^M 0 0 C 10 12 20 12 30 0$/);
});
