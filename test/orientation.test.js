import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGFA } from '../src/core/gfa-parser.js';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';

const cases = [
  ['+', '+', 'A+', 'B+', 'B-', 'A-'],
  ['+', '-', 'A+', 'B-', 'B+', 'A-'],
  ['-', '+', 'A-', 'B+', 'B-', 'A+'],
  ['-', '-', 'A-', 'B-', 'B+', 'A+']
];

for (const [fromOrientation, toOrientation, from, to, rcFrom, rcTo] of cases) {
  test(`reverse complement orientation ${fromOrientation}${toOrientation}`, () => {
    const parsed = parseGFA(`S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t${fromOrientation}\tB\t${toOrientation}\t2M`);
    const graph = buildBidirectedGraph(parsed);
    assert.equal(graph.orientedNodes.length, 4);
    assert.equal(graph.edgePairs.length, 1);
    assert.deepEqual([graph.edgePairs[0].forwardEdge.from, graph.edgePairs[0].forwardEdge.to], [from, to]);
    assert.deepEqual(
      [graph.edgePairs[0].reverseComplementEdge.from, graph.edgePairs[0].reverseComplementEdge.to],
      [rcFrom, rcTo]
    );
  });
}

test('explicit reverse-complement link is deduplicated as one physical edge pair', () => {
  const graph = buildBidirectedGraph(parseGFA([
    'S\tA\tAAAA',
    'S\tB\tCCCC',
    'L\tA\t+\tB\t+\t2M',
    'L\tB\t-\tA\t-\t2M'
  ].join('\n')));
  assert.equal(graph.edgePairs.length, 1);
  assert.equal(graph.edges.length, 2);
  assert.deepEqual(graph.edgePairs[0].sourceLinkIndices, [0, 1]);
});

test('reverse-complement self connection is its own edge pair', () => {
  const graph = buildBidirectedGraph(parseGFA('S\tA\tAAAA\nL\tA\t+\tA\t-\t2M'));
  assert.equal(graph.edgePairs.length, 1);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edgePairs[0].isOwnReverseComplement, true);
});

test('orientation-specific labels and colours remain separate on paired nodes', () => {
  const graph = buildBidirectedGraph(parseGFA('S\tA\tAAAA\tLB:Z:forward\tL2:Z:reverse\tCL:Z:#112233\tC2:Z:#445566'));
  assert.equal(graph.segments[0].orientationStyle['+'].label, 'forward');
  assert.equal(graph.segments[0].orientationStyle['-'].label, 'reverse');
  assert.equal(graph.orientedNodes[0].color, '#112233');
  assert.equal(graph.orientedNodes[1].color, '#445566');
});
