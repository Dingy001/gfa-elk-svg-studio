import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { buildExpandedLayoutGraph, initialiseExpandedPoints, solveExpandedPointLayout } from '../src/layout/expanded-graph.js';

const graphFrom = (gfa) => buildBidirectedGraph(parseGFA(gfa));
const internalSprings = (expanded, segmentId) => expanded.springs.filter((spring) => spring.type === 'internal' && spring.segmentId === segmentId);
const assemblySprings = (expanded) => expanded.springs.filter((spring) => spring.type === 'assembly');
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);
const polylineArcLength = (points) => points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
const segmentPoints = (points, segmentId) => points.filter((point) => point.segmentId === segmentId).sort((first, second) => first.index - second.index);

function manualExpanded(points, drawnLength = 100, options = {}) {
  const segmentPoints = points.map((_, index) => ({
    id: `A::${index}`,
    type: 'segment',
    segmentId: 'A',
    index,
    endpoint: index === 0 ? 'first' : (index === points.length - 1 ? 'last' : null)
  }));
  const internalEdgeCount = points.length - 1;
  return {
    nodeSegmentLength: drawnLength / internalEdgeCount,
    assemblyEdgeLength: 5,
    slackAwareSlackThreshold: options.slackAwareSlackThreshold ?? 3,
    slackAwareKinkThresholdDeg: options.slackAwareKinkThresholdDeg ?? 45,
    slackAwareEndpointEpsilon: options.slackAwareEndpointEpsilon ?? 1e-8,
    points: segmentPoints,
    springs: segmentPoints.slice(1).map((point, index) => ({
      id: `A::spring:${index}`,
      type: 'internal',
      segmentId: 'A',
      from: `A::${index}`,
      to: point.id,
      desiredLength: drawnLength / internalEdgeCount
    })),
    segments: {
      A: {
        segmentId: 'A',
        bpLength: 1000,
        drawnLength,
        internalEdgeCount,
        pointCount: points.length,
        internalSpringLength: drawnLength / internalEdgeCount
      }
    },
    segmentPairs: []
  };
}

const initializeManualRoute = (route, options) => initialiseExpandedPoints(manualExpanded(route, 100, options), { routes: { A: route } });

test('expanded graph gives longer segments more points than shorter segments', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000\nS\tB\t*\tLN:i:10000');
  const expanded = buildExpandedLayoutGraph(graph);
  assert.ok(expanded.segments.B.pointCount > expanded.segments.A.pointCount);
});

test('expanded graph internal springs form a contiguous segment chain', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:10000');
  const expanded = buildExpandedLayoutGraph(graph);
  const segment = expanded.segments.A;
  const springs = internalSprings(expanded, 'A');
  assert.equal(springs.length, segment.pointCount - 1);
  springs.forEach((spring, index) => {
    assert.equal(spring.from, `A::${index}`);
    assert.equal(spring.to, `A::${index + 1}`);
  });
});

test('expanded graph internal spring desired lengths sum to segment.drawnLength', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:10000');
  const expanded = buildExpandedLayoutGraph(graph);
  const total = internalSprings(expanded, 'A').reduce((sum, spring) => sum + spring.desiredLength, 0);
  assert.ok(Math.abs(total - expanded.segments.A.drawnLength) < 1e-9);
});

for (const [fromOrientation, toOrientation, expectedFrom, expectedTo] of [
  ['+', '+', 'A::2', 'B::0'],
  ['+', '-', 'A::2', 'B::2'],
  ['-', '+', 'A::0', 'B::0'],
  ['-', '-', 'A::0', 'B::2']
]) {
  test(`expanded graph assembly endpoint mapping ${fromOrientation}${toOrientation}`, () => {
    const graph = graphFrom(`S\tA\t*\tLN:i:1000\nS\tB\t*\tLN:i:1000\nL\tA\t${fromOrientation}\tB\t${toOrientation}\t1M`);
    const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
    const spring = assemblySprings(expanded)[0];
    assert.equal(spring.from, expectedFrom);
    assert.equal(spring.to, expectedTo);
    assert.equal(spring.desiredLength, 5);
  });
}

test('expanded graph uses physical EdgePairs so reverse-complement links do not duplicate assembly springs', () => {
  const graph = graphFrom([
    'S\tA\t*\tLN:i:1000',
    'S\tB\t*\tLN:i:1000',
    'L\tA\t+\tB\t+\t1M',
    'L\tB\t-\tA\t-\t1M'
  ].join('\n'));
  const expanded = buildExpandedLayoutGraph(graph);
  assert.equal(graph.edgePairs.length, 1);
  assert.equal(assemblySprings(expanded).length, 1);
});

test('expanded point initialisation assigns finite coordinates to every point', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000\nS\tB\t*\tLN:i:1000\nL\tA\t+\tB\t+\t1M');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, {
    routes: {
      A: [{ x: 0, y: 0 }, { x: 250, y: 0 }],
      B: [{ x: 255, y: 0 }, { x: 505, y: 0 }]
    }
  });
  for (const point of initialized.points) {
    assert.ok(Number.isFinite(point.x));
    assert.ok(Number.isFinite(point.y));
  }
});

test('expanded point initialisation normalizes around the segment arc midpoint', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, {
    routes: { A: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }] }
  });
  const middle = initialized.pointById['A::2'];
  assert.ok(Math.abs(middle.x - 100) < 1e-9);
  assert.ok(Math.abs(middle.y - 100) < 1e-9);
  const points = initialized.points.filter((point) => point.segmentId === 'A');
  assert.ok(Math.abs(polylineArcLength(points) - initialized.segments.A.drawnLength) / initialized.segments.A.drawnLength <= 0.01);
});

test('expanded point initialisation samples straight routes at equal arc intervals', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, { routes: { A: [{ x: 0, y: 0 }, { x: 250, y: 0 }] } });
  const points = initialized.points.filter((point) => point.segmentId === 'A');
  const spacings = points.slice(1).map((point, index) => distance(points[index], point));
  for (const spacing of spacings) assert.ok(Math.abs(spacing - spacings[0]) < 1e-9);
  assert.ok(Math.abs(polylineArcLength(points) - initialized.segments.A.drawnLength) / initialized.segments.A.drawnLength <= 0.01);
});

test('expanded point initialisation samples curved routes by arc length rather than route index', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, {
    routes: { A: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }] }
  });
  const middle = initialized.pointById['A::2'];
  assert.ok(Math.abs(middle.x - 100) < 1e-9);
  assert.ok(Math.abs(middle.y - 100) < 1e-9);
  const points = initialized.points.filter((point) => point.segmentId === 'A');
  assert.ok(Math.abs(polylineArcLength(points) - initialized.segments.A.drawnLength) / initialized.segments.A.drawnLength <= 0.01);
});

test('expanded point initialisation separates exact-zero assembly endpoints deterministically', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000\nS\tB\t*\tLN:i:1000\nL\tA\t+\tB\t+\t1M');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, {
    randomSeed: 7,
    routes: {
      A: [{ x: 0, y: 0 }, { x: 250, y: 0 }],
      B: [{ x: 250, y: 0 }, { x: 500, y: 0 }]
    }
  });
  const spring = assemblySprings(initialized)[0];
  const separation = distance(initialized.pointById[spring.from], initialized.pointById[spring.to]);
  assert.ok(Math.abs(separation - initialized.assemblyEdgeLength) < 1e-9);
});

test('slack-aware initializer keeps CURRENT_ROUTE when slack is below threshold despite a kink', () => {
  const route = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 60, y: 20 }, { x: 80, y: 20 }];
  const initialized = initializeManualRoute(route);
  const segment = initialized.segments.A;
  assert.ok(segment.slackRatio < 3);
  assert.ok(segment.currentRouteInitialMaxTurningAngle > 45);
  assert.equal(segment.initializerType, 'CURRENT_ROUTE');
  assert.equal(segment.triggeredConstantCurvature, false);
});

test('slack-aware initializer keeps CURRENT_ROUTE for high slack without a high kink', () => {
  const step = 10;
  const theta = 40 * Math.PI / 180;
  const route = [{ x: 0, y: 0 }];
  for (let index = 0; index < 8; index += 1) {
    route.push({ x: route.at(-1).x + step * Math.cos(index * theta), y: route.at(-1).y + step * Math.sin(index * theta) });
  }
  const initialized = initializeManualRoute(route);
  const segment = initialized.segments.A;
  assert.ok(segment.slackRatio >= 3);
  assert.ok(segment.currentRouteInitialMaxTurningAngle < 45);
  assert.equal(segment.initializerType, 'CURRENT_ROUTE');
  assert.equal(segment.triggeredConstantCurvature, false);
});

test('slack-aware initializer uses CONSTANT_CURVATURE for high slack with a high kink', () => {
  const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 7, y: 3 }];
  const initialized = initializeManualRoute(route);
  const segment = initialized.segments.A;
  const points = segmentPoints(initialized.points, 'A');
  assert.ok(segment.slackRatio >= 3);
  assert.ok(segment.currentRouteInitialMaxTurningAngle >= 45);
  assert.equal(segment.initializerType, 'CONSTANT_CURVATURE');
  assert.equal(segment.triggeredConstantCurvature, true);
  assert.equal(segment.fallbackReason, null);
  assert.ok(Math.abs(polylineArcLength(points) / segment.drawnLength - 1) < 1e-6);
});

test('slack-aware initializer safely falls back when constant-curvature geometry is infeasible', () => {
  const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 0, y: 0 }];
  const initialized = initializeManualRoute(route, { slackAwareSlackThreshold: 0, slackAwareKinkThresholdDeg: 0 });
  const segment = initialized.segments.A;
  assert.equal(segment.initializerType, 'CURRENT_ROUTE');
  assert.ok(segment.fallbackReason);
  assert.ok(initialized.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('slack-aware initializer is deterministic for identical routes and options', () => {
  const route = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }, { x: 20, y: 10 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 7, y: 3 }];
  const first = initializeManualRoute(route);
  const second = initializeManualRoute(route);
  assert.deepEqual(first.points, second.points);
  assert.deepEqual(first.initializationDiagnostics, second.initializationDiagnostics);
  assert.equal(first.segments.A.initializerType, second.segments.A.initializerType);
});

test('expanded force solver keeps segment chains finite and pulls assembly springs toward target length', () => {
  const graph = graphFrom('S\tA\t*\tLN:i:1000\nS\tB\t*\tLN:i:1000\nL\tA\t+\tB\t+\t1M');
  const expanded = buildExpandedLayoutGraph(graph, { nodeSegmentLength: 125 });
  const initialized = initialiseExpandedPoints(expanded, {
    routes: {
      A: [{ x: 0, y: 0 }, { x: 250, y: 0 }],
      B: [{ x: 280, y: 0 }, { x: 530, y: 0 }]
    }
  });
  const spring = assemblySprings(initialized)[0];
  const beforeDistance = distance(initialized.pointById[spring.from], initialized.pointById[spring.to]);
  const solved = solveExpandedPointLayout(initialized, { iterations: 160, maxStep: 1.5 });
  const afterDistance = distance(solved.pointById[spring.from], solved.pointById[spring.to]);
  assert.ok(afterDistance < beforeDistance);
  assert.ok(Math.abs(afterDistance - spring.desiredLength) < Math.abs(beforeDistance - spring.desiredLength));
  for (const point of solved.points) {
    assert.ok(Number.isFinite(point.x));
    assert.ok(Number.isFinite(point.y));
  }
  for (const segment of Object.values(solved.segments)) {
    const points = solved.points.filter((point) => point.segmentId === segment.segmentId).sort((first, second) => first.index - second.index);
    const ratio = polylineArcLength(points) / segment.drawnLength;
    assert.ok(ratio > 0.95 && ratio < 1.05);
  }
});

test('expanded solver separates coincident non-neighbour points', () => {
  const expanded = {
    points: [
      { id: 'A::0', segmentId: 'A', index: 0, x: 0, y: 0 },
      { id: 'B::0', segmentId: 'B', index: 0, x: 0, y: 0 }
    ],
    springs: [],
    segments: {}
  };
  const solved = solveExpandedPointLayout(expanded, { iterations: 5, centeringStrength: 0 });
  assert.ok(distance(solved.pointById['A::0'], solved.pointById['B::0']) > 0);
});

test('expanded solver excludes direct internal neighbours from repulsion', () => {
  const expanded = {
    points: [
      { id: 'A::0', segmentId: 'A', index: 0, x: 0, y: 0 },
      { id: 'A::1', segmentId: 'A', index: 1, x: 10, y: 0 }
    ],
    springs: [{ id: 'A::spring:0', type: 'internal', segmentId: 'A', from: 'A::0', to: 'A::1', desiredLength: 10 }],
    segments: { A: { segmentId: 'A', drawnLength: 10 } }
  };
  const solved = solveExpandedPointLayout(expanded, { iterations: 40, centeringStrength: 0 });
  assert.ok(Math.abs(distance(solved.pointById['A::0'], solved.pointById['A::1']) - 10) < 1e-6);
});

test('expanded solver excludes direct assembly neighbours from repulsion', () => {
  const expanded = {
    points: [
      { id: 'A::0', segmentId: 'A', index: 0, x: 0, y: 0 },
      { id: 'B::0', segmentId: 'B', index: 0, x: 5, y: 0 }
    ],
    springs: [{ id: 'assembly:A-B', pairId: 'A-B', type: 'assembly', from: 'A::0', to: 'B::0', desiredLength: 5 }],
    segments: {}
  };
  const solved = solveExpandedPointLayout(expanded, { iterations: 40, centeringStrength: 0 });
  assert.ok(Math.abs(distance(solved.pointById['A::0'], solved.pointById['B::0']) - 5) < 1e-6);
});

test('expanded solver repels non-adjacent points from the same segment', () => {
  const expanded = {
    points: [
      { id: 'A::0', segmentId: 'A', index: 0, x: 0, y: 0 },
      { id: 'A::1', segmentId: 'A', index: 1, x: 10, y: 0 },
      { id: 'A::2', segmentId: 'A', index: 2, x: 20, y: 0 },
      { id: 'A::3', segmentId: 'A', index: 3, x: 0, y: 0 }
    ],
    springs: [
      { id: 'A::spring:0', type: 'internal', from: 'A::0', to: 'A::1', desiredLength: 10 },
      { id: 'A::spring:1', type: 'internal', from: 'A::1', to: 'A::2', desiredLength: 10 },
      { id: 'A::spring:2', type: 'internal', from: 'A::2', to: 'A::3', desiredLength: 10 }
    ],
    segments: {}
  };
  const solved = solveExpandedPointLayout(expanded, {
    iterations: 1,
    internalSpringStrength: 0,
    centeringStrength: 0,
    repulsionStrength: 8
  });
  assert.ok(distance(solved.pointById['A::0'], solved.pointById['A::3']) > 0);
});

test('expanded solver keeps all coordinates finite under coincident-point repulsion', () => {
  const expanded = {
    points: Array.from({ length: 8 }, (_, index) => ({ id: `P::${index}`, segmentId: 'P', index, x: 0, y: 0 })),
    springs: [],
    segments: {}
  };
  const solved = solveExpandedPointLayout(expanded, { iterations: 25, centeringStrength: 0 });
  for (const point of solved.points) {
    assert.ok(Number.isFinite(point.x));
    assert.ok(Number.isFinite(point.y));
  }
  assert.equal(solved.solver.diagnostics.allFinite, true);
});

test('expanded solver is deterministic for identical inputs and options', () => {
  const expanded = {
    points: [
      { id: 'A::0', segmentId: 'A', index: 0, x: 0, y: 0 },
      { id: 'B::0', segmentId: 'B', index: 0, x: 0, y: 0 },
      { id: 'C::0', segmentId: 'C', index: 0, x: 1, y: 0 }
    ],
    springs: [],
    segments: {}
  };
  const options = { iterations: 30, repulsionStrength: 9, centeringStrength: 0 };
  const first = solveExpandedPointLayout(expanded, options);
  const second = solveExpandedPointLayout(expanded, options);
  assert.deepEqual(first.points, second.points);
  assert.deepEqual(first.solver.diagnostics, second.solver.diagnostics);
});
