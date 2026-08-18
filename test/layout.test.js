import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { layoutGraph } from '../src/layout/index.js';
import { buildElkGraph } from '../src/layout/build-elk-graph.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const graphFrom = (gfa) => buildBidirectedGraph(parseGFA(gfa));

function centerlineSignature(layout) {
  return Object.fromEntries(Object.entries(layout.singleNodes).map(([id, node]) => [
    id,
    node.points.map((point) => [Number(point.x.toFixed(6)), Number(point.y.toFixed(6))])
  ]));
}

function drawnLengthSignature(layout) {
  return Object.fromEntries(Object.entries(layout.segmentPairs).map(([id, pair]) => [id, pair.drawnLength]));
}

function topologySignature(layout) {
  const topology = layout.junctionLayout.topology;
  return {
    junctions: topology.junctions.length,
    segments: topology.segments.length,
    physicalLinks: topology.physicalLinks.length,
    activeSprings: layout.junctionLayout.activeSprings.length,
    singleEdges: layout.singleEdges.length
  };
}

function springTargetSignature(layout) {
  return {
    junctionSpringTargets: layout.junctionLayout.junctionSpringTargets,
    activeSprings: layout.junctionLayout.activeSprings
      .map((spring) => [spring.segmentId, spring.target])
      .sort((a, b) => a[0].localeCompare(b[0])),
    routeTargets: Object.entries(layout.junctionLayout.routeDiagnostics)
      .map(([id, diagnostic]) => [id, diagnostic?.targetRouteLength ?? null])
      .sort((a, b) => a[0].localeCompare(b[0]))
  };
}

test('ELK lays out canonical segment pairs and post-processing keeps strands adjacent', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('bubble.gfa')));
  const layout = await layoutGraph(graph, { preset: 'bandage' });
  assert.equal(Object.keys(layout.segmentPairs).length, graph.segments.length);
  assert.equal(Object.keys(layout.orientedNodes).length, graph.segments.length * 2);
  for (const segment of graph.segments) {
    const positive = layout.orientedNodes[`${segment.id}+`];
    const negative = layout.orientedNodes[`${segment.id}-`];
    const distance = Math.hypot(positive.center.x - negative.center.x, positive.center.y - negative.center.y);
    assert.ok(distance > 0 && distance < 60);
    assert.ok(positive.tangentStart.x * negative.tangentStart.x + positive.tangentStart.y * negative.tangentStart.y < -0.99);
  }
});

test('multiple connected components are packed without sharing centers', async () => {
  const graph = buildBidirectedGraph(parseGFA('S\tA\tAAAA\nS\tB\tCCCC\nS\tC\tGGGG\nL\tA\t+\tB\t+\t1M'));
  const layout = await layoutGraph(graph);
  assert.equal(layout.statistics.componentCount, 2);
  assert.notDeepEqual(layout.centers.A, layout.centers.C);
});

test('ELK coarse graph contains one node per SegmentPair and one edge per physical connection', () => {
  const graph = graphFrom([
    'S\tA\tAAAA',
    'S\tB\tCCCC',
    'L\tA\t+\tB\t+\t1M',
    'L\tB\t-\tA\t-\t1M'
  ].join('\n'));
  const elkGraph = buildElkGraph(graph);
  assert.deepEqual(elkGraph.children.map((node) => node.id), ['segment:A', 'segment:B']);
  assert.equal(elkGraph.edges.length, 1);
  assert.ok(elkGraph.children.every((node) => node.width > node.height));
});

test('same randomSeed reproduces junction geometry', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { randomSeed: 42 });
  const second = await layoutGraph(graph, { randomSeed: 42 });
  assert.equal(first.randomSeed, 42);
  assert.equal(second.randomSeed, 42);
  assert.deepEqual(centerlineSignature(first), centerlineSignature(second));
});

test('different randomSeed produces different centerline geometry', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { randomSeed: 42 });
  const second = await layoutGraph(graph, { randomSeed: 43 });
  assert.notDeepEqual(centerlineSignature(first), centerlineSignature(second));
});

test('different randomSeed does not change segment drawn lengths', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { randomSeed: 42 });
  const second = await layoutGraph(graph, { randomSeed: 43 });
  assert.deepEqual(drawnLengthSignature(first), drawnLengthSignature(second));
});

test('different randomSeed does not change topology counts', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { randomSeed: 42 });
  const second = await layoutGraph(graph, { randomSeed: 43 });
  assert.equal(graph.segments.length, 4);
  assert.equal(graph.edgePairs.length, 4);
  assert.deepEqual(topologySignature(first), topologySignature(second));
});

test('different randomSeed does not change target spring lengths', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const first = await layoutGraph(graph, { randomSeed: 42 });
  const second = await layoutGraph(graph, { randomSeed: 43 });
  assert.deepEqual(springTargetSignature(first), springTargetSignature(second));

  const firstElk = buildElkGraph(graph, { randomSeed: 42 });
  const secondElk = buildElkGraph(graph, { randomSeed: 43 });
  assert.equal(firstElk.layoutOptions['elk.stress.desiredEdgeLength'], secondElk.layoutOptions['elk.stress.desiredEdgeLength']);
  assert.equal(firstElk.edges.length, secondElk.edges.length);
});

test('multiple redraw seeds produce distinct bubble centerlines', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const signatures = await Promise.all([101, 102, 103].map(async (randomSeed) => JSON.stringify(centerlineSignature(await layoutGraph(graph, { randomSeed })))));
  assert.equal(new Set(signatures).size, 3);
});
