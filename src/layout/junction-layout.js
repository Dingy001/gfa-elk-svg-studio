import { buildJunctionTopology } from './junction-topology.js';
import { junctionCenterDistanceForVisibleLength, junctionRouteTrimLength } from '../geometry/route-trim.js';
import { createSeededRandom, mixSeed, normalizeLayoutSeed } from './random-seed.js';

const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const multiply = (point, scalar) => ({ x: point.x * scalar, y: point.y * scalar });
const magnitude = (point) => Math.hypot(point.x, point.y);
const normalize = (point, fallback = { x: 1, y: 0 }) => {
  const length = magnitude(point);
  return length < 1e-9 ? { ...fallback } : multiply(point, 1 / length);
};
const perpendicular = (point) => ({ x: -point.y, y: point.x });

function stableHash(value) {
  return mixSeed(value);
}

function pairKey(first, second) {
  return [first, second].sort().join('|');
}

function buildRoutingPairs(segmentPairs, options) {
  return new Map(segmentPairs.map((pair) => [pair.segmentId, pair]));
}

function buildJunctionSprings(topology, pairById, options) {
  const springTargets = {};
  const activeByJunctionPair = new Map();
  for (const segment of topology.segments) {
    if (segment.startJunction === segment.endJunction) continue;
    const pair = pairById.get(segment.segmentId);
    if (!pair) continue;
    const target = junctionCenterDistanceForVisibleLength(pair.drawnLength, options.junctionRadius);
    springTargets[segment.segmentId] = target;
    const key = pairKey(segment.startJunction, segment.endJunction);
    const spring = {
      firstId: segment.startJunction,
      secondId: segment.endJunction,
      segmentId: segment.segmentId,
      target
    };
    const current = activeByJunctionPair.get(key);
    if (!current || spring.target < current.target) activeByJunctionPair.set(key, spring);
  }
  return { springs: [...activeByJunctionPair.values()], springTargets };
}

function polylineArcLength(points) {
  return points.slice(1).reduce((sum, point, index) => sum + magnitude(subtract(point, points[index])), 0);
}

function relaxSpringDistances(positions, springs, passes, strength) {
  for (let pass = 0; pass < passes; pass += 1) {
    for (const spring of springs) {
      const { firstId, secondId, target } = spring;
      let delta = subtract(positions[secondId], positions[firstId]);
      if (magnitude(delta) < 1e-6) delta = { x: 1, y: 0 };
      const distance = Math.max(1e-6, magnitude(delta));
      if (distance <= target) continue;
      const direction = multiply(delta, 1 / distance);
      const correction = (distance - target) * 0.5 * strength;
      positions[firstId] = add(positions[firstId], multiply(direction, correction));
      positions[secondId] = add(positions[secondId], multiply(direction, -correction));
    }
  }
}

function layoutJunctionCenters(topology, springs, options, seed = 0) {
  const ids = topology.junctions.map((junction) => junction.id);
  if (ids.length === 0) return {};
  if (ids.length === 1) return { [ids[0]]: { x: 0, y: 0 } };
  const random = createSeededRandom(seed);
  const radius = Math.max(55, ids.length * 13);
  const initialOrder = [...ids].sort((first, second) => {
    const difference = stableHash(`${seed}:${first}`) - stableHash(`${seed}:${second}`);
    return difference || first.localeCompare(second);
  });
  const positions = Object.fromEntries(initialOrder.map((id, index) => {
    const angleJitter = ids.length <= 2 ? 0 : (random() - 0.5) * (Math.PI * 1.4 / ids.length);
    const angle = (Math.PI * 2 * index) / ids.length + 0.37 + angleJitter;
    const localRadius = radius * (0.82 + random() * 0.36);
    return [id, { x: Math.cos(angle) * localRadius, y: Math.sin(angle) * localRadius }];
  }));
  const requestedIterations = options.junctionSolverIterations ?? 900;
  const iterations = Math.min(requestedIterations, ids.length > 100 ? 180 : (ids.length > 50 ? 360 : requestedIterations));
  const springStrength = options.junctionSpringStrength ?? 0.055;
  const repulsion = options.junctionRepulsion ?? 5200;
  const gravity = options.junctionGravity ?? 0.012;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const forces = Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0 }]));
    for (let first = 0; first < ids.length; first += 1) {
      for (let second = first + 1; second < ids.length; second += 1) {
        const firstId = ids[first];
        const secondId = ids[second];
        let delta = subtract(positions[secondId], positions[firstId]);
        if (magnitude(delta) < 1e-6) delta = { x: 0.17 + first * 0.03, y: 0.23 + second * 0.02 };
        const distance = magnitude(delta);
        const direction = multiply(delta, 1 / distance);
        const force = repulsion / Math.max(25, distance * distance);
        forces[firstId] = add(forces[firstId], multiply(direction, -force));
        forces[secondId] = add(forces[secondId], multiply(direction, force));
      }
    }
    for (const spring of springs) {
      const { firstId, secondId, target } = spring;
      const delta = subtract(positions[secondId], positions[firstId]);
      const distance = Math.max(1e-6, magnitude(delta));
      const direction = multiply(delta, 1 / distance);
      const force = Math.max(0, distance - target) * springStrength;
      forces[firstId] = add(forces[firstId], multiply(direction, force));
      forces[secondId] = add(forces[secondId], multiply(direction, -force));
    }
    const temperature = 0.15 + 8 * Math.pow(1 - iteration / iterations, 1.35);
    for (const id of ids) {
      forces[id] = add(forces[id], multiply(positions[id], -gravity));
      const forceLength = magnitude(forces[id]);
      const displacement = forceLength > temperature ? multiply(forces[id], temperature / forceLength) : forces[id];
      positions[id] = add(positions[id], displacement);
    }
    const centroid = multiply(ids.reduce((sum, id) => add(sum, positions[id]), { x: 0, y: 0 }), 1 / ids.length);
    for (const id of ids) positions[id] = subtract(positions[id], centroid);
    relaxSpringDistances(positions, springs, 1, 0.35);
  }
  relaxSpringDistances(positions, springs, 80, 0.85);
  const centroid = multiply(ids.reduce((sum, id) => add(sum, positions[id]), { x: 0, y: 0 }), 1 / ids.length);
  for (const id of ids) positions[id] = subtract(positions[id], centroid);
  return positions;
}

function quadraticPoint(start, control, end, t) {
  const inverse = 1 - t;
  return {
    x: inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x,
    y: inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y
  };
}

function quadraticRoute(start, control, end, dummyCount) {
  const route = [start];
  for (let index = 0; index < dummyCount; index += 1) {
    route.push(quadraticPoint(start, control, end, (index + 1) / (dummyCount + 1)));
  }
  route.push(end);
  return route;
}

function routeNodeCount(pair, options, selfLoop) {
  const unit = options.junctionSegmentUnit ?? 58;
  const maximum = options.junctionMaxDummyNodes ?? 7;
  const count = clamp(Math.ceil(pair.drawnLength / unit), 1, maximum);
  return selfLoop ? Math.max(4, count) : Math.max(0, count - 1);
}

function routeDistinctSegment(segment, pair, positions, parallelIndex, parallelCount, centroid, options) {
  const start = positions[segment.startJunction];
  const end = positions[segment.endJunction];
  const chord = subtract(end, start);
  const chordLength = Math.max(1, magnitude(chord));
  const normal = normalize(perpendicular(chord));
  const midpoint = multiply(add(start, end), 0.5);
  const trim = junctionRouteTrimLength(chordLength, options.junctionRadius);
  const targetRouteLength = pair.drawnLength + trim * 2;
  let dummyCount = routeNodeCount(pair, options, false);
  if (targetRouteLength > chordLength + 0.5) dummyCount = Math.max(2, dummyCount);
  const positiveControl = add(midpoint, normal);
  const negativeControl = add(midpoint, multiply(normal, -1));
  let side;
  if (parallelCount > 1) {
    side = parallelIndex % 2 === 0 ? 1 : -1;
  } else {
    side = magnitude(subtract(positiveControl, centroid)) >= magnitude(subtract(negativeControl, centroid)) ? 1 : -1;
    if (targetRouteLength <= chordLength + 0.5 && (stableHash(segment.segmentId) & 1)) side *= -1;
  }
  const routeForBend = (bendMagnitude) => quadraticRoute(
    start,
    add(midpoint, multiply(normal, bendMagnitude * side)),
    end,
    dummyCount
  );
  let bend = 0;
  if (targetRouteLength > chordLength + 1e-6 && dummyCount > 0) {
    let lower = 0;
    let upper = Math.max(1, targetRouteLength);
    while (polylineArcLength(routeForBend(upper)) < targetRouteLength) upper *= 2;
    for (let iteration = 0; iteration < 48; iteration += 1) {
      const candidate = (lower + upper) / 2;
      if (polylineArcLength(routeForBend(candidate)) < targetRouteLength) lower = candidate;
      else upper = candidate;
    }
    bend = upper;
  }
  const route = routeForBend(bend);
  const fullRouteArc = polylineArcLength(route);
  return {
    route,
    diagnostics: {
      targetRouteLength,
      fullRouteArc,
      routeLengthError: fullRouteArc - targetRouteLength,
      startTrim: trim,
      endTrim: trim,
      chordLength,
      bend
    }
  };
}

function routeSelfLoop(segment, pair, positions, loopIndex, loopCount, centroid, options) {
  const junction = positions[segment.startJunction];
  const outward = normalize(subtract(junction, centroid), {
    x: Math.cos((Math.PI * 2 * loopIndex) / Math.max(1, loopCount)),
    y: Math.sin((Math.PI * 2 * loopIndex) / Math.max(1, loopCount))
  });
  const baseAngle = Math.atan2(outward.y, outward.x)
    + (loopCount > 1 ? (loopIndex - (loopCount - 1) / 2) * Math.min(0.9, Math.PI * 1.6 / loopCount) : 0);
  const direction = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
  const side = perpendicular(direction);
  const radius = Math.max(42, pair.drawnLength * (options.junctionLoopScale ?? 0.48));
  const pointCount = routeNodeCount(pair, options, true);
  const route = [junction];
  for (let index = 0; index < pointCount; index += 1) {
    const t = (index + 1) / (pointCount + 1);
    const forward = Math.sin(Math.PI * t) * radius;
    const lateral = Math.sin(Math.PI * 2 * t) * radius * 0.48;
    route.push(add(junction, add(multiply(direction, forward), multiply(side, lateral))));
  }
  route.push(junction);
  return route;
}

function buildRoutes(topology, pairById, junctions, options) {
  const centroid = multiply(Object.values(junctions).reduce((sum, point) => add(sum, point), { x: 0, y: 0 }), 1 / Math.max(1, Object.keys(junctions).length));
  const parallelGroups = new Map();
  const loopGroups = new Map();
  for (const segment of topology.segments) {
    const collection = segment.startJunction === segment.endJunction ? loopGroups : parallelGroups;
    const key = segment.startJunction === segment.endJunction
      ? segment.startJunction
      : pairKey(segment.startJunction, segment.endJunction);
    if (!collection.has(key)) collection.set(key, []);
    collection.get(key).push(segment);
  }
  const routes = {};
  const routeDiagnostics = {};
  for (const group of parallelGroups.values()) {
    group.sort((a, b) => a.segmentId.localeCompare(b.segmentId));
    group.forEach((segment, index) => {
      const result = routeDistinctSegment(segment, pairById.get(segment.segmentId), junctions, index, group.length, centroid, options);
      routes[segment.segmentId] = result.route;
      routeDiagnostics[segment.segmentId] = result.diagnostics;
    });
  }
  for (const group of loopGroups.values()) {
    group.sort((a, b) => a.segmentId.localeCompare(b.segmentId));
    group.forEach((segment, index) => {
      routes[segment.segmentId] = routeSelfLoop(segment, pairById.get(segment.segmentId), junctions, index, group.length, centroid, options);
      routeDiagnostics[segment.segmentId] = null;
    });
  }
  return { routes, routeDiagnostics };
}

function orientation(first, second, third) {
  return (second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x);
}

function properIntersection(firstStart, firstEnd, secondStart, secondEnd) {
  const shared = [firstStart, firstEnd].some((first) => [secondStart, secondEnd].some((second) => magnitude(subtract(first, second)) < 1e-5));
  if (shared) return false;
  const a = orientation(firstStart, firstEnd, secondStart);
  const b = orientation(firstStart, firstEnd, secondEnd);
  const c = orientation(secondStart, secondEnd, firstStart);
  const d = orientation(secondStart, secondEnd, firstEnd);
  return a * b < -1e-8 && c * d < -1e-8;
}

function scoreRoutes(routes) {
  const entries = Object.entries(routes);
  let crossings = 0;
  const allPoints = [];
  for (let first = 0; first < entries.length; first += 1) {
    const firstRoute = entries[first][1];
    allPoints.push(...firstRoute);
    for (let second = first + 1; second < entries.length; second += 1) {
      const secondRoute = entries[second][1];
      for (let firstIndex = 1; firstIndex < firstRoute.length; firstIndex += 1) {
        for (let secondIndex = 1; secondIndex < secondRoute.length; secondIndex += 1) {
          if (properIntersection(firstRoute[firstIndex - 1], firstRoute[firstIndex], secondRoute[secondIndex - 1], secondRoute[secondIndex])) crossings += 1;
        }
      }
    }
  }
  const minX = Math.min(...allPoints.map((point) => point.x));
  const maxX = Math.max(...allPoints.map((point) => point.x));
  const minY = Math.min(...allPoints.map((point) => point.y));
  const maxY = Math.max(...allPoints.map((point) => point.y));
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const aspectPenalty = Math.abs(Math.log(width / height));
  return { score: crossings * 1000 + aspectPenalty, crossings, aspectRatio: width / height };
}

export async function layoutJunctionGraph(graph, segmentPairs, options = {}) {
  const maximumSegments = options.junctionLayoutMaxSegments ?? 160;
  if (graph.segments.length > maximumSegments) return null;
  const topology = buildJunctionTopology(graph);
  const pairById = buildRoutingPairs(segmentPairs, options);
  const { springs, springTargets } = buildJunctionSprings(topology, pairById, options);
  const baseSeed = normalizeLayoutSeed(options.randomSeed);
  const candidateCount = options.junctionCandidateCount
    ?? (graph.segments.length <= 60 ? 14 : (graph.segments.length <= 160 ? 7 : 2));
  let best = null;
  for (let candidate = 0; candidate < candidateCount; candidate += 1) {
    const candidateSeed = mixSeed(baseSeed, candidate + 1);
    const junctions = layoutJunctionCenters(topology, springs, options, candidateSeed);
    const { routes, routeDiagnostics } = buildRoutes(topology, pairById, junctions, options);
    const quality = scoreRoutes(routes);
    if (!best || quality.score < best.quality.score) best = { junctions, routes, routeDiagnostics, quality, candidate, candidateSeed };
    if (quality.crossings === 0 && quality.aspectRatio >= 0.58 && quality.aspectRatio <= 1.72) break;
  }
  return {
    topology,
    junctions: best.junctions,
    routes: best.routes,
    routeDiagnostics: best.routeDiagnostics,
    junctionSpringTargets: springTargets,
    activeSprings: springs,
    solver: 'deterministic-junction-spring',
    quality: best.quality,
    candidate: best.candidate,
    candidateSeed: best.candidateSeed,
    randomSeed: baseSeed,
    warning: null
  };
}
