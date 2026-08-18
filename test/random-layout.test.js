import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { compareExpandedLayouts } from '../src/layout/expanded-randomization.js';
import { layoutGraph } from '../src/layout/index.js';
import { renderSVG } from '../src/render/svg-renderer.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const graphFrom = (gfa) => buildBidirectedGraph(parseGFA(gfa));
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

function pointSignature(expandedLayout) {
  return expandedLayout.points.map((point) => [point.id, point.x, point.y]);
}

function topologyAndTargetSignature(expandedLayout) {
  return {
    pointIds: expandedLayout.points.map((point) => point.id),
    segments: Object.values(expandedLayout.segments).map((segment) => [
      segment.segmentId,
      segment.drawnLength,
      segment.pointCount,
      segment.internalEdgeCount,
      segment.internalSpringLength
    ]),
    springs: expandedLayout.springs.map((spring) => [spring.id, spring.type, spring.from, spring.to, spring.desiredLength])
  };
}

function cubicPoint(start, firstControl, secondControl, end, fraction) {
  const inverse = 1 - fraction;
  return {
    x: inverse ** 3 * start.x + 3 * inverse ** 2 * fraction * firstControl.x + 3 * inverse * fraction ** 2 * secondControl.x + fraction ** 3 * end.x,
    y: inverse ** 3 * start.y + 3 * inverse ** 2 * fraction * firstControl.y + 3 * inverse * fraction ** 2 * secondControl.y + fraction ** 3 * end.y
  };
}

function svgPathArcLength(path, subdivisions = 40) {
  const tokens = path.match(/[MCL]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? [];
  let index = 0;
  let current = null;
  let total = 0;
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === 'M') {
      current = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
      continue;
    }
    if (command === 'L') {
      const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
      total += distance(current, end);
      current = end;
      continue;
    }
    assert.equal(command, 'C');
    const firstControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const secondControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    let previous = current;
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = cubicPoint(current, firstControl, secondControl, end, step / subdivisions);
      total += distance(previous, point);
      previous = point;
    }
    current = end;
  }
  return total;
}

test('same layoutSeed reproduces initial points, solved points, and single SVG', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { layoutSeed: 12345 });
  const second = await layoutGraph(graph, { layoutSeed: 12345 });
  assert.equal(first.layoutSeed, 12345);
  assert.equal(first.expandedLayout.initialCoordinateChecksum, second.expandedLayout.initialCoordinateChecksum);
  assert.equal(first.expandedLayout.finalCoordinateChecksum, second.expandedLayout.finalCoordinateChecksum);
  assert.deepEqual(pointSignature(first.initialExpandedLayout), pointSignature(second.initialExpandedLayout));
  assert.deepEqual(pointSignature(first.expandedLayout), pointSignature(second.expandedLayout));
  assert.equal(renderSVG(graph, first, { displayMode: 'single' }), renderSVG(graph, second, { displayMode: 'single' }));
});

test('different layoutSeed creates meaningfully different expanded initial coordinates', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { layoutSeed: 12345 });
  const second = await layoutGraph(graph, { layoutSeed: 67890 });
  assert.notEqual(first.expandedLayout.initialCoordinateChecksum, second.expandedLayout.initialCoordinateChecksum);
  const secondById = second.initialExpandedLayout.pointById;
  const rms = Math.sqrt(first.initialExpandedLayout.points.reduce((sum, point) => {
    const delta = distance(point, secondById[point.id]);
    return sum + delta * delta;
  }, 0) / first.initialExpandedLayout.points.length);
  assert.ok(rms > 5, `initial coordinate RMS difference ${rms}`);
});

test('different layoutSeed reaches internally different final geometry', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { layoutSeed: 12345 });
  const second = await layoutGraph(graph, { layoutSeed: 67890 });
  const comparison = compareExpandedLayouts(first.expandedLayout, second.expandedLayout);
  assert.notEqual(first.expandedLayout.finalCoordinateChecksum, second.expandedLayout.finalCoordinateChecksum);
  assert.ok(comparison.score > 1, `layout difference score ${comparison.score}`);
});

test('different layoutSeed preserves expanded topology and every target length', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { layoutSeed: 12345 });
  const second = await layoutGraph(graph, { layoutSeed: 67890 });
  assert.deepEqual(topologyAndTargetSignature(first.expandedLayout), topologyAndTargetSignature(second.expandedLayout));
  assert.equal(graph.edgePairs.length, first.expandedLayout.springs.filter((spring) => spring.type === 'assembly').length);
});

test('seeded randomization can be disabled without changing expanded topology or lengths', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const randomized = await layoutGraph(graph, { layoutSeed: 42 });
  const deterministic = await layoutGraph(graph, { layoutSeed: 42, randomizeInitialGeometry: false });
  assert.equal(randomized.initialExpandedLayout.randomization.enabled, true);
  assert.equal(deterministic.initialExpandedLayout.randomization.enabled, false);
  assert.deepEqual(topologyAndTargetSignature(randomized.expandedLayout), topologyAndTargetSignature(deterministic.expandedLayout));
});

test('multiple layout seeds preserve SVG lengths, assembly constraints, and finite coordinates', async () => {
  const graph = graphFrom([
    'S\tLONG\t*\tLN:i:50000',
    'S\tMID\t*\tLN:i:10000',
    'S\tSHORT\t*\tLN:i:1000',
    'L\tLONG\t+\tMID\t+\t1M',
    'L\tMID\t+\tSHORT\t+\t1M',
    'L\tSHORT\t+\tLONG\t+\t1M'
  ].join('\n'));
  for (const layoutSeed of [1, 2, 3, 42, 12345, 3935595031, 0xffffffff]) {
    const layout = await layoutGraph(graph, { layoutSeed });
    assert.ok(layout.expandedLayout.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
    for (const segment of graph.segments) {
      const node = layout.singleNodes[segment.id];
      const ratio = svgPathArcLength(node.svgPath) / node.drawnLength;
      assert.ok(ratio >= 0.95 && ratio <= 1.05, `${layoutSeed}:${segment.id} SVG ratio ${ratio}`);
      assert.doesNotMatch(node.svgPath, /NaN|Infinity/);
    }
    for (const spring of layout.expandedLayout.springs.filter((candidate) => candidate.type === 'assembly')) {
      const actual = distance(layout.expandedLayout.pointById[spring.from], layout.expandedLayout.pointById[spring.to]);
      assert.ok(actual < 8, `${layoutSeed}:${spring.pairId} assembly distance ${actual}`);
    }
  }
});
