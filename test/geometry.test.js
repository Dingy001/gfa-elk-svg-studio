import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { buildGraphGeometry } from '../src/geometry/graph-geometry.js';
import { calculateSegmentDrawnLengths, segmentBpLength } from '../src/geometry/node-scale.js';
import { junctionCenterDistanceForVisibleLength, junctionRouteTrimLength } from '../src/geometry/route-trim.js';
import { distance, dot, length, project } from '../src/geometry/vector.js';
import { layoutGraph } from '../src/layout/index.js';
import { buildSegmentPairs } from '../src/layout/segment-pair.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const graphFrom = (gfa) => buildBidirectedGraph(parseGFA(gfa));
const finitePoint = (point) => Number.isFinite(point.x) && Number.isFinite(point.y);

test('single SegmentPair creates equal, separated, opposite oriented nodes', () => {
  const graph = graphFrom('S\tA\tAAAA');
  const geometry = buildGraphGeometry(graph, { centers: { A: { x: 0, y: 0 } } });
  const positive = geometry.orientedNodes['A+'];
  const negative = geometry.orientedNodes['A-'];
  assert.equal(positive.length, negative.length);
  assert.ok(distance(positive.center, negative.center) >= positive.width);
  assert.ok(dot(positive.tailTangent, negative.tailTangent) < -0.999999);
  assert.notEqual(positive.svgPath, negative.svgPath);
});

test('normal ++ edge uses biological source head and target tail ports', async () => {
  const graph = graphFrom('S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t+\tB\t+\t1M');
  const layout = await layoutGraph(graph);
  const edge = layout.edges.find((candidate) => candidate.source === 'A+' && candidate.target === 'B+');
  assert.deepEqual(edge.p0, layout.orientedNodes['A+'].ports.head.position);
  assert.deepEqual(edge.p3, layout.orientedNodes['B+'].ports.tail.position);
  assert.equal(edge.type, 'normal');
  assert.ok(distance(edge.p0, edge.p3) < distance(layout.centers.A, layout.centers.B));
});

test('+- edge targets B- biological tail rather than a screen-side endpoint', async () => {
  const graph = graphFrom('S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t+\tB\t-\t1M');
  const layout = await layoutGraph(graph);
  const edge = layout.edges.find((candidate) => candidate.source === 'A+' && candidate.target === 'B-');
  assert.deepEqual(edge.p0, layout.orientedNodes['A+'].ports.head.position);
  assert.deepEqual(edge.p3, layout.orientedNodes['B-'].ports.tail.position);
});

test('bubble branches remain spatially distinct', async () => {
  const graph = graphFrom(await fixture('bubble.gfa'));
  const layout = await layoutGraph(graph);
  assert.ok(distance(layout.centers.B, layout.centers.C) > 1);
  assert.notDeepEqual(layout.orientedNodes['B+'].center, layout.orientedNodes['C+'].center);
});

test('cycle preset produces a two-dimensional cycle rather than a collinear chain', async () => {
  const graph = graphFrom(await fixture('cycle.gfa'));
  const layout = await layoutGraph(graph, { preset: 'cycle' });
  const centers = Object.values(layout.centers);
  const xSpan = Math.max(...centers.map((point) => point.x)) - Math.min(...centers.map((point) => point.x));
  const ySpan = Math.max(...centers.map((point) => point.y)) - Math.min(...centers.map((point) => point.y));
  assert.ok(xSpan > 10);
  assert.ok(ySpan > 10);
});

test('self-loop and reverse-pair create finite outward curves', async () => {
  const graph = graphFrom(await fixture('self-loop.gfa'));
  const layout = await layoutGraph(graph);
  const selfLoop = layout.edges.find((edge) => edge.type === 'self-loop');
  const reversePair = layout.edges.find((edge) => edge.type === 'reverse-pair');
  assert.ok(selfLoop && reversePair);
  for (const edge of [selfLoop, reversePair]) {
    for (const point of [edge.p0, edge.p1, edge.p2, edge.p3]) assert.ok(finitePoint(point));
    assert.ok(distance(edge.p1, edge.p0) > 1);
    assert.ok(distance(edge.p2, edge.p3) > 1);
  }
  const pair = layout.segmentPairs.A;
  assert.ok(Math.abs(project(reversePair.p1, pair.center, pair.tangent)) > pair.drawnLength / 2);
});

test('segment drawn length keeps strict linear bp proportions above minimum', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:10000\nS\tB\t*\tLN:i:20000\nS\tC\t*\tLN:i:50000');
  const lengths = calculateSegmentDrawnLengths(graph.segments);
  assert.ok(Math.abs(lengths.get('B') - lengths.get('A') * 2) < 1e-9);
  assert.ok(Math.abs(lengths.get('C') - lengths.get('A') * 5) < 1e-9);
});

test('segment drawn length uses Bandage global target scale', () => {
  const graph = graphFrom(Array.from({ length: 20 }, (_, index) => `S\tS${index}\t*\tLN:i:1000`).join('\n'));
  const lengths = calculateSegmentDrawnLengths(graph.segments);
  const totalDrawn = [...lengths.values()].reduce((sum, value) => sum + value, 0);
  assert.equal(totalDrawn, Math.max(graph.segments.length * 40, 500));
  assert.equal(lengths.get('S0'), 40);
});

test('segment bp length comes from sequence or LN tag', () => {
  const graph = graphFrom('S\tA\tACGT\nS\tB\t*\tLN:i:123');
  assert.equal(segmentBpLength(graph.segments.find((segment) => segment.id === 'A')), 4);
  assert.equal(segmentBpLength(graph.segments.find((segment) => segment.id === 'B')), 123);
});

test('drawn length counts each physical segment once, not both orientations', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000');
  assert.equal(graph.orientedNodes.length, 2);
  const lengths = calculateSegmentDrawnLengths(graph.segments);
  assert.equal(lengths.get('A'), 500);
});

test('synthetic diagonal centers rotate parallel double strands with unit frame', () => {
  const graph = graphFrom('S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t+\tB\t+\t1M');
  const geometry = buildGraphGeometry(graph, { centers: { A: { x: 0, y: 0 }, B: { x: 100, y: 100 } } }, { optimizePortDirections: false });
  const pair = geometry.segmentPairs.A;
  assert.ok(Math.abs(pair.angle) > 0.2);
  assert.ok(Math.abs(dot(pair.tangent, pair.normal)) < 1e-6);
  assert.ok(Math.abs(length(pair.tangent) - 1) < 1e-6);
  assert.ok(Math.abs(length(pair.normal) - 1) < 1e-6);
  const positive = geometry.orientedNodes['A+'];
  const negative = geometry.orientedNodes['A-'];
  assert.ok(Math.abs(Math.abs(dot(positive.tailTangent, negative.tailTangent)) - 1) < 1e-6);
});

test('public geometry pipeline accepts explicit SegmentPairs plus ELK centers', () => {
  const graph = graphFrom('S\tA\tAAAA');
  const pairs = buildSegmentPairs(graph);
  const geometry = buildGraphGeometry(graph, pairs, { centers: { A: { x: 25, y: 30 } } }, { rotateSegments: false });
  assert.deepEqual(geometry.segmentPairs.A.center, { x: 25, y: 30 });
  assert.ok(geometry.orientedNodes['A+']);
  assert.ok(geometry.orientedNodes['A-']);
});

test('geometry uses segment.drawnLength for node centerline length', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:10000\nS\tB\t*\tLN:i:50000');
  const pairs = buildSegmentPairs(graph);
  const geometry = buildGraphGeometry(graph, pairs, { centers: { A: { x: 0, y: 0 }, B: { x: 1000, y: 0 } } }, { rotateSegments: false });
  assert.equal(geometry.segmentPairs.A.drawnLength, graph.segments.find((segment) => segment.id === 'A').drawnLength);
  assert.equal(geometry.orientedNodes['A+'].length, geometry.segmentPairs.A.drawnLength);
  assert.ok(Math.abs(distance(geometry.orientedNodes['A+'].start, geometry.orientedNodes['A+'].end) - geometry.segmentPairs.A.drawnLength) < 1e-9);
  assert.ok(Math.abs(geometry.segmentPairs.B.drawnLength - geometry.segmentPairs.A.drawnLength * 5) < 1e-9);
});

test('junction spring target is derived from drawn length plus actual trim', () => {
  const drawnLength = 5;
  const junctionRadius = 16;
  const centerDistance = junctionCenterDistanceForVisibleLength(drawnLength, junctionRadius);
  const trim = junctionRouteTrimLength(centerDistance, junctionRadius);
  assert.ok(Math.abs(centerDistance - (drawnLength + trim * 2)) < 1e-9);
  assert.ok(Math.abs(centerDistance - 15) < 1e-9);
  assert.ok(Math.abs(trim - 5) < 1e-9);
});

test('junction routed visible centerlines track segment.drawnLength', async () => {
  const graph = graphFrom([
    'S\tA\t*\tLN:i:100000',
    'S\tB\t*\tLN:i:20000',
    'S\tC\t*\tLN:i:1000',
    'S\tD\t*\tLN:i:1000',
    'L\tA\t+\tB\t+\t1M',
    'L\tB\t+\tC\t+\t1M',
    'L\tC\t+\tD\t+\t1M',
    'L\tD\t+\tA\t+\t1M'
  ].join('\n'));
  const layout = await layoutGraph(graph);
  for (const segment of graph.segments) {
    const pair = layout.segmentPairs[segment.id];
    const node = layout.singleNodes[segment.id];
    const visibleRatio = node.visibleCenterlineArc / pair.drawnLength;
    assert.ok(Math.abs(visibleRatio - 1) <= 0.05);
    const diagnostic = layout.junctionLayout.routeDiagnostics[segment.id];
    assert.ok(Math.abs(diagnostic.routeLengthError) / diagnostic.targetRouteLength <= 0.05);
  }
});

test('single geometry has one canonical node and one curve per physical connection', async () => {
  const graph = graphFrom(await fixture('linear.gfa'));
  const layout = await layoutGraph(graph);
  assert.equal(Object.keys(layout.singleNodes).length, graph.segments.length);
  assert.equal(layout.singleEdges.length, graph.edgePairs.length);
  assert.equal(Object.keys(layout.orientedNodes).length, graph.orientedNodes.length);
  assert.equal(layout.edges.length, graph.edges.length);
  assert.ok(layout.boundsSingle.width > 0 && layout.boundsSingle.height > 0);
});

test('single geometry preserves biological orientation when choosing canonical endpoints', async () => {
  const graph = graphFrom('S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t+\tB\t-\t1M');
  const layout = await layoutGraph(graph);
  const edge = layout.singleEdges[0];
  assert.deepEqual(edge.p0, layout.singleNodes.A.ports['+'].head.position);
  assert.deepEqual(edge.p3, layout.singleNodes.B.ports['-'].tail.position);
  assert.equal(edge.orientedFrom, 'A+');
  assert.equal(edge.orientedTo, 'B-');
});

test('junction single geometry keeps physical connectors local and uses expanded polylines', async () => {
  const graph = graphFrom(await fixture('linear.gfa'));
  const layout = await layoutGraph(graph);
  assert.ok(layout.junctionLayout);
  assert.equal(Object.keys(layout.junctionLayout.routes).length, graph.segments.length);
  assert.equal(layout.junctionLayout.solver, 'deterministic-junction-spring');
  assert.ok(Number.isFinite(layout.junctionLayout.quality.crossings));
  for (const node of Object.values(layout.singleNodes)) {
    assert.equal(node.renderAsStroke, true);
    assert.equal(node.routeMode, 'expanded-point-spatial-relaxation');
    assert.ok(node.routePoints.length >= 2);
    assert.match(node.svgPath, /^M .* L /);
    assert.doesNotMatch(node.svgPath, / [CQ] /);
    assert.equal(node.renderPathMode, 'polyline');
    assert.doesNotMatch(node.svgPath, /NaN|Infinity/);
  }
  for (const edge of layout.singleEdges) {
    assert.ok(distance(edge.p0, edge.p3) <= layout.geometryOptions.junctionRadius * 2 + 1e-6);
    if (distance(edge.p0, edge.p3) >= 0.75) {
      assert.equal(edge.pathMode, 'straight');
      assert.match(edge.svgPath, /^M .* L /);
      assert.doesNotMatch(edge.svgPath, / C /);
    }
  }
});

test('expanded single geometry switches path rendering without changing solved coordinates', async () => {
  const graph = graphFrom([
    'S\tA\t*\tLN:i:175718',
    'S\tB\t*\tLN:i:30000',
    'S\tC\t*\tLN:i:5000',
    'L\tA\t+\tB\t+\t1M',
    'L\tB\t+\tC\t+\t1M',
    'L\tC\t+\tA\t+\t1M'
  ].join('\n'));
  const common = { layoutSeed: 3935595031 };
  const polyline = await layoutGraph(graph, { ...common, renderPathMode: 'polyline' });
  const smooth = await layoutGraph(graph, { ...common, renderPathMode: 'smooth' });
  assert.equal(polyline.expandedLayout.finalCoordinateChecksum, smooth.expandedLayout.finalCoordinateChecksum);
  assert.deepEqual(polyline.expandedLayout.points, smooth.expandedLayout.points);
  assert.deepEqual(polyline.singleEdges, smooth.singleEdges);
  for (const segment of graph.segments) {
    const polylineNode = polyline.singleNodes[segment.id];
    const smoothNode = smooth.singleNodes[segment.id];
    assert.deepEqual(polylineNode.points, smoothNode.points);
    assert.equal(polylineNode.renderPathMode, 'polyline');
    assert.match(polylineNode.svgPath, /^M .* L /);
    assert.doesNotMatch(polylineNode.svgPath, / [CQ] /);
    assert.equal((polylineNode.svgPath.match(/ L /g) ?? []).length, polylineNode.points.length - 1);
    assert.equal(smoothNode.renderPathMode, 'smooth');
    assert.match(smoothNode.svgPath, / C /);
    assert.doesNotMatch(polylineNode.svgPath, /NaN|Infinity/);
  }
});

test('final single geometry uses solved expanded points without endpoint trim', async () => {
  const graph = graphFrom([
    'S\tA\t*\tLN:i:10000',
    'S\tB\t*\tLN:i:3000',
    'L\tA\t+\tB\t-\t1M'
  ].join('\n'));
  const layout = await layoutGraph(graph, { randomSeed: 73 });
  for (const segment of graph.segments) {
    const expandedPoints = layout.expandedLayout.points
      .filter((point) => point.segmentId === segment.id)
      .sort((first, second) => first.index - second.index);
    const node = layout.singleNodes[segment.id];
    assert.equal(node.routeMode, 'expanded-point-spatial-relaxation');
    assert.deepEqual(node.expandedPointIds, expandedPoints.map((point) => point.id));
    assert.deepEqual(node.points, expandedPoints.map((point) => ({ x: point.x, y: point.y })));
    assert.deepEqual(node.centerlineStart, { x: expandedPoints[0].x, y: expandedPoints[0].y });
    assert.deepEqual(node.centerlineEnd, { x: expandedPoints.at(-1).x, y: expandedPoints.at(-1).y });
    assert.equal(node.startTrimLength, 0);
    assert.equal(node.endTrimLength, 0);
    assert.doesNotMatch(node.svgPath, / Q /);
  }
});

test('single assembly geometry connects the solved expanded endpoints', async () => {
  const graph = graphFrom('S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t+\tB\t-\t1M');
  const layout = await layoutGraph(graph, { randomSeed: 91 });
  const spring = layout.expandedLayout.springs.find((candidate) => candidate.type === 'assembly');
  const edge = layout.singleEdges.find((candidate) => candidate.pairId === spring.pairId);
  const source = layout.expandedLayout.pointById[spring.from];
  const target = layout.expandedLayout.pointById[spring.to];
  assert.deepEqual(edge.p0, { x: source.x, y: source.y });
  assert.deepEqual(edge.p3, { x: target.x, y: target.y });
  assert.ok(Math.abs(distance(edge.p0, edge.p3) - distance(
    layout.expandedLayout.pointById[spring.from],
    layout.expandedLayout.pointById[spring.to]
  )) < 1e-9);
});

test('single self-loop and hairpin geometry stay finite', async () => {
  const graph = graphFrom(await fixture('self-loop.gfa'));
  const layout = await layoutGraph(graph);
  assert.ok(layout.singleEdges.some((edge) => edge.type === 'self-loop'));
  assert.ok(layout.singleEdges.some((edge) => edge.type === 'reverse-pair'));
  for (const edge of layout.singleEdges) {
    for (const point of [edge.p0, edge.p1, edge.p2, edge.p3]) assert.ok(finitePoint(point));
  }
});
