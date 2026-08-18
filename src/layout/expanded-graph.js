import { buildSegmentPairs } from './segment-pair.js';
import { DEFAULT_GEOMETRY_OPTIONS } from '../geometry/geometry-options.js';

export const DEFAULT_NODE_SEGMENT_LENGTH = 20;
export const DEFAULT_ASSEMBLY_EDGE_LENGTH = 5;

const pointId = (segmentId, index) => `${segmentId}::${index}`;
const sourceEndpoint = (orientation) => orientation === '+' ? 'last' : 'first';
const targetEndpoint = (orientation) => orientation === '+' ? 'first' : 'last';
const endpointIndex = (segment, endpoint) => endpoint === 'last' ? segment.pointCount - 1 : 0;
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);
const interpolate = (first, second, fraction) => ({
  x: first.x + (second.x - first.x) * fraction,
  y: first.y + (second.y - first.y) * fraction
});
const subtract = (first, second) => ({ x: first.x - second.x, y: first.y - second.y });
const add = (first, second) => ({ x: first.x + second.x, y: first.y + second.y });
const multiply = (point, scalar) => ({ x: point.x * scalar, y: point.y * scalar });
const SLACK_AWARE_CLOSURE_TOLERANCE = 1e-6;
const SLACK_AWARE_ARC_RELATIVE_TOLERANCE = 1e-6;
const CURRENT_ROUTE = 'CURRENT_ROUTE';
const CONSTANT_CURVATURE = 'CONSTANT_CURVATURE';

export function buildExpandedLayoutGraph(graph, options = {}) {
  if (!graph?.segments || !graph?.edgePairs) throw new TypeError('buildExpandedLayoutGraph expects a bidirected graph');
  const nodeSegmentLength = options.nodeSegmentLength ?? DEFAULT_NODE_SEGMENT_LENGTH;
  const assemblyEdgeLength = options.assemblyEdgeLength ?? DEFAULT_ASSEMBLY_EDGE_LENGTH;
  const segmentPairs = options.segmentPairs ?? buildSegmentPairs(graph, options);
  const points = [];
  const springs = [];
  const segments = {};

  for (const pair of segmentPairs) {
    const internalEdgeCount = Math.max(1, Math.ceil(pair.drawnLength / nodeSegmentLength));
    const pointCount = internalEdgeCount + 1;
    const internalSpringLength = pair.drawnLength / internalEdgeCount;
    segments[pair.segmentId] = {
      segmentId: pair.segmentId,
      bpLength: pair.bpLength,
      drawnLength: pair.drawnLength,
      internalEdgeCount,
      pointCount,
      internalSpringLength
    };

    for (let index = 0; index < pointCount; index += 1) {
      points.push({
        id: pointId(pair.segmentId, index),
        type: 'segment',
        segmentId: pair.segmentId,
        index,
        endpoint: index === 0 ? 'first' : (index === pointCount - 1 ? 'last' : null)
      });
    }

    for (let index = 0; index < internalEdgeCount; index += 1) {
      springs.push({
        id: `${pair.segmentId}::spring:${index}`,
        type: 'internal',
        segmentId: pair.segmentId,
        from: pointId(pair.segmentId, index),
        to: pointId(pair.segmentId, index + 1),
        desiredLength: internalSpringLength
      });
    }
  }

  for (const edgePair of graph.edgePairs) {
    const edge = edgePair.forwardEdge;
    const fromSegment = segments[edge.fromSegment];
    const toSegment = segments[edge.toSegment];
    if (!fromSegment || !toSegment) continue;
    const from = pointId(edge.fromSegment, endpointIndex(fromSegment, sourceEndpoint(edge.fromOrientation)));
    const to = pointId(edge.toSegment, endpointIndex(toSegment, targetEndpoint(edge.toOrientation)));
    springs.push({
      id: `assembly:${edgePair.id}`,
      type: 'assembly',
      pairId: edgePair.id,
      from,
      to,
      fromSegment: edge.fromSegment,
      toSegment: edge.toSegment,
      fromOrientation: edge.fromOrientation,
      toOrientation: edge.toOrientation,
      desiredLength: assemblyEdgeLength,
      cigar: edgePair.cigar
    });
  }

  return {
    nodeSegmentLength,
    assemblyEdgeLength,
    slackAwareSlackThreshold: options.slackAwareSlackThreshold ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareSlackThreshold,
    slackAwareKinkThresholdDeg: options.slackAwareKinkThresholdDeg ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareKinkThresholdDeg,
    slackAwareEndpointEpsilon: options.slackAwareEndpointEpsilon ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareEndpointEpsilon,
    points,
    springs,
    segments,
    segmentPairs
  };
}

function samplePolylineByArcLength(route, fraction) {
  const points = (route ?? []).filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { ...points[0] };
  if (fraction <= 0) return { ...points[0] };
  if (fraction >= 1) return { ...points.at(-1) };

  const segmentLengths = points.slice(1).map((point, index) => distance(points[index], point));
  const totalLength = segmentLengths.reduce((sum, value) => sum + value, 0);
  if (totalLength < 1e-9) return { ...points[0] };
  let target = totalLength * fraction;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index];
    if (target <= length || index === segmentLengths.length - 1) {
      const localFraction = length < 1e-9 ? 0 : target / length;
      return interpolate(points[index], points[index + 1], Math.max(0, Math.min(1, localFraction)));
    }
    target -= length;
  }
  return { ...points.at(-1) };
}

function polylineArcLength(points) {
  return points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
}

function midpointByArcLength(points) {
  return samplePolylineByArcLength(points, 0.5);
}

function turningAngleDegrees(previous, current, next) {
  const incoming = subtract(current, previous);
  const outgoing = subtract(next, current);
  const incomingLength = Math.hypot(incoming.x, incoming.y);
  const outgoingLength = Math.hypot(outgoing.x, outgoing.y);
  if (incomingLength < 1e-12 || outgoingLength < 1e-12) return 0;
  const cosine = (incoming.x * outgoing.x + incoming.y * outgoing.y) / (incomingLength * outgoingLength);
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}

function maximumTurningAngleDegrees(points) {
  let maximum = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    maximum = Math.max(maximum, turningAngleDegrees(points[index - 1], points[index], points[index + 1]));
  }
  return maximum;
}

function signedCrossFromChord(point, start, end) {
  return (end.x - start.x) * (point.y - start.y) - (end.y - start.y) * (point.x - start.x);
}

function coarseRouteBendSide(route, start, end) {
  const interior = (route ?? [])
    .slice(1, -1)
    .filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
  const signedMean = interior.reduce((sum, point) => sum + signedCrossFromChord(point, start, end), 0) / Math.max(1, interior.length);
  return signedMean >= 0 ? 1 : -1;
}

function solveConstantTurningAngle(internalEdgeCount, internalEdgeLength, endpointChord) {
  const residual = (theta) => internalEdgeLength * Math.abs(
    Math.sin(internalEdgeCount * theta / 2) / Math.sin(theta / 2)
  ) - endpointChord;
  let low = 1e-14;
  let high = (2 * Math.PI / internalEdgeCount) * (1 - 1e-12);
  if (residual(low) < 0 || residual(high) > 0) throw new Error('constant-curvature root is not bracketed');
  for (let iteration = 0; iteration < 120; iteration += 1) {
    const theta = (low + high) / 2;
    if (residual(theta) > 0) low = theta;
    else high = theta;
  }
  return (low + high) / 2;
}

function constantCurvatureCandidate(segmentPoints, start, end, drawnLength, signedTheta) {
  const internalEdgeCount = segmentPoints.length - 1;
  const internalEdgeLength = drawnLength / internalEdgeCount;
  const chordAngle = Math.atan2(end.y - start.y, end.x - start.x);
  const firstHeading = chordAngle - (internalEdgeCount - 1) * signedTheta / 2;
  const points = [{ ...segmentPoints[0], x: start.x, y: start.y }];
  for (let index = 0; index < internalEdgeCount; index += 1) {
    const previous = points.at(-1);
    const heading = firstHeading + index * signedTheta;
    points.push({
      ...segmentPoints[index + 1],
      x: previous.x + internalEdgeLength * Math.cos(heading),
      y: previous.y + internalEdgeLength * Math.sin(heading)
    });
  }
  const interior = points.slice(1, -1);
  const centroid = {
    x: interior.reduce((sum, point) => sum + point.x, 0) / Math.max(1, interior.length),
    y: interior.reduce((sum, point) => sum + point.y, 0) / Math.max(1, interior.length)
  };
  return {
    points,
    centroidSignedCross: signedCrossFromChord(centroid, start, end),
    endpointClosureError: distance(points.at(-1), end)
  };
}

function validateConstantCurvature(points, start, end, drawnLength, internalEdgeLength) {
  if (!points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) return 'non-finite coordinate';
  const endpointClosureError = distance(points.at(-1), end);
  if (!Number.isFinite(endpointClosureError) || endpointClosureError > SLACK_AWARE_CLOSURE_TOLERANCE) {
    return `endpoint closure error ${endpointClosureError}`;
  }
  const arc = polylineArcLength(points);
  if (!Number.isFinite(arc) || !Number.isFinite(drawnLength) || drawnLength <= 0) return 'non-finite or non-positive arc target';
  if (Math.abs(arc / drawnLength - 1) > SLACK_AWARE_ARC_RELATIVE_TOLERANCE) return `arc ratio ${arc / drawnLength}`;
  for (let index = 1; index < points.length; index += 1) {
    const edgeLength = distance(points[index - 1], points[index]);
    if (!Number.isFinite(edgeLength)) return 'non-finite internal edge length';
    if (Math.abs(edgeLength / internalEdgeLength - 1) > SLACK_AWARE_ARC_RELATIVE_TOLERANCE) {
      return `internal edge ratio ${edgeLength / internalEdgeLength}`;
    }
  }
  if (distance(points[0], start) > SLACK_AWARE_CLOSURE_TOLERANCE) return 'start endpoint moved';
  return null;
}

export function initialiseConstantCurvatureSegment(segment, segmentPoints, coarseRoute, options = {}) {
  const endpointEpsilon = options.endpointEpsilon ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareEndpointEpsilon;
  const internalEdgeCount = segment.internalEdgeCount ?? segmentPoints.length - 1;
  const drawnLength = segment.drawnLength;
  const start = segmentPoints[0];
  const end = segmentPoints.at(-1);
  const endpointChord = distance(start, end);
  if (internalEdgeCount < 2) throw new Error('constant curvature requires at least two internal edges');
  if (!Number.isFinite(drawnLength) || drawnLength <= 0) throw new Error('constant curvature requires a positive finite drawn length');
  if (!Number.isFinite(endpointChord) || endpointChord <= endpointEpsilon) throw new Error('constant curvature requires a non-zero finite endpoint chord');
  const internalEdgeLength = drawnLength / internalEdgeCount;
  const theta = solveConstantTurningAngle(internalEdgeCount, internalEdgeLength, endpointChord);
  const bendSide = options.bendSide ?? coarseRouteBendSide(coarseRoute, start, end);
  const candidates = [theta, -theta].map((signedTheta) => constantCurvatureCandidate(segmentPoints, start, end, drawnLength, signedTheta));
  const selected = candidates.find((candidate) => Math.sign(candidate.centroidSignedCross) === bendSide) ?? candidates[0];
  const fallbackReason = validateConstantCurvature(selected.points, start, end, drawnLength, internalEdgeLength);
  if (fallbackReason) throw new Error(fallbackReason);
  selected.points.at(-1).x = end.x;
  selected.points.at(-1).y = end.y;
  return {
    points: selected.points,
    theta,
    signedTheta: selected === candidates[0] ? theta : -theta,
    endpointClosureError: selected.endpointClosureError
  };
}

function deterministicDirection(key) {
  let hash = 5381;
  for (const character of String(key)) hash = ((hash * 33) ^ character.codePointAt(0)) >>> 0;
  const angle = (hash / 0xffffffff) * Math.PI * 2;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

export function initialiseExpandedPoints(expandedGraph, junctionLayout) {
  if (!expandedGraph?.points || !expandedGraph?.segments) throw new TypeError('initialiseExpandedPoints expects an expanded graph');
  const routes = junctionLayout?.routes ?? {};
  let points = expandedGraph.points.map((point) => {
    const segment = expandedGraph.segments[point.segmentId];
    const denominator = Math.max(1, segment.pointCount - 1);
    const coordinate = samplePolylineByArcLength(routes[point.segmentId], point.index / denominator);
    return { ...point, x: coordinate.x, y: coordinate.y };
  });
  const pointById = new Map(points.map((point) => [point.id, point]));
  const segments = Object.fromEntries(Object.entries(expandedGraph.segments).map(([segmentId, segment]) => [segmentId, { ...segment }]));

  for (const segment of Object.values(segments)) {
    const segmentPoints = points
      .filter((point) => point.segmentId === segment.segmentId)
      .sort((first, second) => first.index - second.index);
    const beforeArc = polylineArcLength(segmentPoints);
    if (beforeArc < 1e-9) continue;
    const midpoint = midpointByArcLength(segmentPoints);
    const scaleFactor = segment.drawnLength / beforeArc;
    for (const point of segmentPoints) {
      const scaled = add(midpoint, multiply(subtract(point, midpoint), scaleFactor));
      point.x = scaled.x;
      point.y = scaled.y;
      pointById.set(point.id, point);
    }
  }

  const slackThreshold = expandedGraph.slackAwareSlackThreshold ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareSlackThreshold;
  const kinkThresholdDeg = expandedGraph.slackAwareKinkThresholdDeg ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareKinkThresholdDeg;
  const endpointEpsilon = expandedGraph.slackAwareEndpointEpsilon ?? DEFAULT_GEOMETRY_OPTIONS.slackAwareEndpointEpsilon;
  const initializationDiagnostics = [];
  for (const segment of Object.values(segments)) {
    const segmentPoints = points
      .filter((point) => point.segmentId === segment.segmentId)
      .sort((first, second) => first.index - second.index);
    const endpointChord = segmentPoints.length > 1 ? distance(segmentPoints[0], segmentPoints.at(-1)) : 0;
    const slackRatio = endpointChord > endpointEpsilon ? segment.drawnLength / endpointChord : null;
    const currentRouteInitialMaxTurningAngle = maximumTurningAngleDegrees(segmentPoints);
    const constantCurvatureBendSide = coarseRouteBendSide(routes[segment.segmentId], segmentPoints[0], segmentPoints.at(-1));
    const trigger = segment.internalEdgeCount >= 2
      && endpointChord > endpointEpsilon
      && Number.isFinite(slackRatio)
      && Number.isFinite(currentRouteInitialMaxTurningAngle)
      && slackRatio >= slackThreshold
      && currentRouteInitialMaxTurningAngle >= kinkThresholdDeg;
    let initializerType = CURRENT_ROUTE;
    let fallbackReason = endpointChord <= endpointEpsilon ? 'endpoint chord is at or below epsilon' : null;
    if (trigger) {
      try {
        const initialized = initialiseConstantCurvatureSegment(segment, segmentPoints, routes[segment.segmentId], {
          endpointEpsilon,
          bendSide: constantCurvatureBendSide
        });
        initialized.points.forEach((replacement, index) => {
          segmentPoints[index].x = replacement.x;
          segmentPoints[index].y = replacement.y;
          pointById.set(segmentPoints[index].id, segmentPoints[index]);
        });
        initializerType = CONSTANT_CURVATURE;
        fallbackReason = null;
      } catch (error) {
        fallbackReason = error instanceof Error ? error.message : String(error);
      }
    }
    Object.assign(segment, {
      initializerType,
      slackRatio,
      currentRouteInitialMaxTurningAngle,
      triggeredConstantCurvature: trigger,
      constantCurvatureBendSide,
      fallbackReason
    });
    initializationDiagnostics.push({
      segmentId: segment.segmentId,
      initializerType,
      endpointChord,
      slackRatio,
      initialMaxTurningAngle: currentRouteInitialMaxTurningAngle,
      triggeredConstantCurvature: trigger,
      constantCurvatureBendSide,
      fallbackReason
    });
  }

  const assemblyLength = expandedGraph.assemblyEdgeLength ?? DEFAULT_ASSEMBLY_EDGE_LENGTH;
  for (const spring of expandedGraph.springs.filter((candidate) => candidate.type === 'assembly')) {
    const source = pointById.get(spring.from);
    const target = pointById.get(spring.to);
    if (!source || !target || distance(source, target) >= 1e-6) continue;
    const direction = deterministicDirection(`${spring.pairId}:${junctionLayout?.randomSeed ?? 0}`);
    const offset = multiply(direction, assemblyLength / 2);
    source.x -= offset.x;
    source.y -= offset.y;
    target.x += offset.x;
    target.y += offset.y;
  }

  points = points.map((point) => ({ ...point }));
  return {
    ...expandedGraph,
    points,
    segments,
    initializationDiagnostics,
    pointById: Object.fromEntries(points.map((point) => [point.id, point]))
  };
}

export function applySlackAwareInitializerSelection(currentRouteLayout, selectionLayout) {
  if (!currentRouteLayout?.points || !selectionLayout?.segments) {
    throw new TypeError('applySlackAwareInitializerSelection expects current-route and selection layouts');
  }
  const points = currentRouteLayout.points.map((point) => ({ ...point }));
  const segments = Object.fromEntries(Object.entries(currentRouteLayout.segments).map(([segmentId, segment]) => [segmentId, { ...segment }]));
  const diagnostics = [];
  for (const [segmentId, selection] of Object.entries(selectionLayout.segments)) {
    const segment = segments[segmentId];
    if (!segment) continue;
    Object.assign(segment, {
      initializerType: selection.initializerType,
      slackRatio: selection.slackRatio,
      currentRouteInitialMaxTurningAngle: selection.currentRouteInitialMaxTurningAngle,
      triggeredConstantCurvature: selection.triggeredConstantCurvature,
      constantCurvatureBendSide: selection.constantCurvatureBendSide,
      fallbackReason: selection.fallbackReason
    });
    if (selection.initializerType === CONSTANT_CURVATURE) {
      const currentPoints = points
        .filter((point) => point.segmentId === segmentId)
        .sort((first, second) => first.index - second.index);
      const selectedPoints = selectionLayout.points
        .filter((point) => point.segmentId === segmentId)
        .sort((first, second) => first.index - second.index);
      if (selectedPoints.length === currentPoints.length
        && selectedPoints.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) {
        selectedPoints.forEach((replacement, index) => {
          currentPoints[index].x = replacement.x;
          currentPoints[index].y = replacement.y;
        });
      } else {
        segment.initializerType = CURRENT_ROUTE;
        segment.fallbackReason = 'selected constant-curvature coordinates are invalid';
      }
    }
    const selectionDiagnostic = selectionLayout.initializationDiagnostics?.find((row) => row.segmentId === segmentId);
    diagnostics.push({
      ...selectionDiagnostic,
      initializerType: segment.initializerType,
      fallbackReason: segment.fallbackReason
    });
  }
  return {
    ...currentRouteLayout,
    points,
    segments,
    initializationDiagnostics: diagnostics,
    pointById: Object.fromEntries(points.map((point) => [point.id, point]))
  };
}

function applySpringConstraint(pointById, spring, strength, maxCorrection) {
  const source = pointById.get(spring.from);
  const target = pointById.get(spring.to);
  if (!source || !target) return 0;
  let delta = subtract(target, source);
  let length = Math.hypot(delta.x, delta.y);
  if (length < 1e-9) {
    delta = deterministicDirection(spring.id);
    length = 1;
  }
  const direction = multiply(delta, 1 / length);
  const desiredLength = Math.max(0, Number(spring.desiredLength) || 0);
  const rawCorrection = (length - desiredLength) * strength * 0.5;
  const correction = Math.max(-maxCorrection, Math.min(maxCorrection, rawCorrection));
  source.x += direction.x * correction;
  source.y += direction.y * correction;
  target.x -= direction.x * correction;
  target.y -= direction.y * correction;
  return Math.abs(length - desiredLength);
}

const springPairKey = (firstId, secondId) => firstId < secondId
  ? `${firstId}\u0000${secondId}`
  : `${secondId}\u0000${firstId}`;

function buildDirectSpringPairs(springs) {
  return new Set(springs.map((spring) => springPairKey(spring.from, spring.to)));
}

function applyPointRepulsion(points, directSpringPairs, options) {
  const displacements = points.map(() => ({ x: 0, y: 0 }));
  const radiusSquared = options.radius * options.radius;
  for (let firstIndex = 0; firstIndex < points.length; firstIndex += 1) {
    const first = points[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < points.length; secondIndex += 1) {
      const second = points[secondIndex];
      if (directSpringPairs.has(springPairKey(first.id, second.id))) continue;
      let delta = subtract(second, first);
      const squaredDistance = delta.x * delta.x + delta.y * delta.y;
      if (squaredDistance >= radiusSquared) continue;
      const pairDistance = Math.sqrt(squaredDistance);
      if (pairDistance < 1e-9) delta = deterministicDirection(springPairKey(first.id, second.id));
      else delta = multiply(delta, 1 / pairDistance);
      const magnitude = options.strength / (squaredDistance + options.softening);
      displacements[firstIndex].x -= delta.x * magnitude;
      displacements[firstIndex].y -= delta.y * magnitude;
      displacements[secondIndex].x += delta.x * magnitude;
      displacements[secondIndex].y += delta.y * magnitude;
    }
  }

  let maxDisplacement = 0;
  for (let index = 0; index < points.length; index += 1) {
    const displacement = displacements[index];
    const magnitude = Math.hypot(displacement.x, displacement.y);
    const scale = magnitude > options.stepLimit ? options.stepLimit / magnitude : 1;
    points[index].x += displacement.x * scale;
    points[index].y += displacement.y * scale;
    maxDisplacement = Math.max(maxDisplacement, magnitude * scale);
  }
  return maxDisplacement;
}

function buildPointComponents(points, springs) {
  const neighbours = new Map(points.map((point) => [point.id, []]));
  for (const spring of springs) {
    if (!neighbours.has(spring.from) || !neighbours.has(spring.to)) continue;
    neighbours.get(spring.from).push(spring.to);
    neighbours.get(spring.to).push(spring.from);
  }
  const pointById = new Map(points.map((point) => [point.id, point]));
  const visited = new Set();
  const components = [];
  for (const point of points) {
    if (visited.has(point.id)) continue;
    const component = [];
    const pending = [point.id];
    visited.add(point.id);
    while (pending.length > 0) {
      const id = pending.pop();
      component.push(pointById.get(id));
      for (const neighbour of neighbours.get(id)) {
        if (visited.has(neighbour)) continue;
        visited.add(neighbour);
        pending.push(neighbour);
      }
    }
    components.push(component);
  }
  return components;
}

function applyWeakCentering(components, strength, stepLimit) {
  if (strength <= 0) return;
  for (const component of components) {
    const centroid = component.reduce((sum, point) => add(sum, point), { x: 0, y: 0 });
    centroid.x /= component.length;
    centroid.y /= component.length;
    for (const point of component) {
      const displacement = multiply(subtract(centroid, point), strength);
      const magnitude = Math.hypot(displacement.x, displacement.y);
      const scale = magnitude > stepLimit ? stepLimit / magnitude : 1;
      point.x += displacement.x * scale;
      point.y += displacement.y * scale;
    }
  }
}

function nonNeighbourMetrics(points, directSpringPairs, closeThreshold) {
  let minimumDistance = Infinity;
  let veryClosePairCount = 0;
  const pairs = [];
  for (let firstIndex = 0; firstIndex < points.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < points.length; secondIndex += 1) {
      const first = points[firstIndex];
      const second = points[secondIndex];
      if (directSpringPairs.has(springPairKey(first.id, second.id))) continue;
      const pairDistance = distance(first, second);
      minimumDistance = Math.min(minimumDistance, pairDistance);
      if (pairDistance < closeThreshold) veryClosePairCount += 1;
      pairs.push({ pointA: first.id, pointB: second.id, distance: pairDistance });
    }
  }
  pairs.sort((first, second) => first.distance - second.distance || first.pointA.localeCompare(second.pointA) || first.pointB.localeCompare(second.pointB));
  return {
    minimumDistance: Number.isFinite(minimumDistance) ? minimumDistance : null,
    veryClosePairCount,
    closestPairs: pairs.slice(0, 20)
  };
}

function segmentArcMetrics(points, segments) {
  const errors = Object.values(segments ?? {}).map((segment) => {
    const segmentPoints = points
      .filter((point) => point.segmentId === segment.segmentId)
      .sort((first, second) => first.index - second.index);
    const arcLength = polylineArcLength(segmentPoints);
    const ratio = segment.drawnLength > 0 ? arcLength / segment.drawnLength : 1;
    return { segmentId: segment.segmentId, drawnLength: segment.drawnLength, arcLength, ratio, relativeError: Math.abs(ratio - 1) };
  });
  return {
    max: errors.length > 0 ? Math.max(...errors.map((entry) => entry.relativeError)) : 0,
    mean: errors.length > 0 ? errors.reduce((sum, entry) => sum + entry.relativeError, 0) / errors.length : 0,
    segments: errors
  };
}

function assemblySpringMetrics(points, springs) {
  const pointById = new Map(points.map((point) => [point.id, point]));
  const errors = springs.filter((spring) => spring.type === 'assembly').map((spring) => {
    const actualLength = distance(pointById.get(spring.from), pointById.get(spring.to));
    const error = Math.abs(actualLength - spring.desiredLength);
    return { pairId: spring.pairId, from: spring.from, to: spring.to, desiredLength: spring.desiredLength, actualLength, error };
  });
  return {
    max: errors.length > 0 ? Math.max(...errors.map((entry) => entry.error)) : 0,
    mean: errors.length > 0 ? errors.reduce((sum, entry) => sum + entry.error, 0) / errors.length : 0,
    springs: errors
  };
}

function componentBoundingBoxes(components) {
  return components.map((component, index) => {
    const xs = component.map((point) => point.x);
    const ys = component.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { component: index, pointCount: component.length, minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  });
}

export function solveExpandedPointLayout(expandedGraph, options = {}) {
  if (!expandedGraph?.points || !expandedGraph?.springs) throw new TypeError('solveExpandedPointLayout expects an initialized expanded graph');
  const iterations = options.iterations ?? 500;
  const internalSpringStrength = options.internalSpringStrength ?? 1;
  const assemblySpringStrength = options.assemblySpringStrength ?? 0.4;
  const maxStep = options.maxStep ?? 2;
  const repulsionStrength = options.repulsionStrength ?? 2;
  const repulsionRadius = options.repulsionRadius ?? 24;
  const repulsionSoftening = options.repulsionSoftening ?? 4;
  const centeringStrength = options.centeringStrength ?? 0.0001;
  const veryCloseThreshold = options.veryCloseThreshold ?? 2;
  const points = expandedGraph.points.map((point) => ({ ...point }));
  const initialPoints = points.map((point) => ({ ...point }));
  const pointById = new Map(points.map((point) => [point.id, point]));
  const internalSprings = expandedGraph.springs.filter((spring) => spring.type === 'internal');
  const assemblySprings = expandedGraph.springs.filter((spring) => spring.type === 'assembly');
  const directSpringPairs = buildDirectSpringPairs(expandedGraph.springs);
  const components = buildPointComponents(points, expandedGraph.springs);
  const initialComponents = buildPointComponents(initialPoints, expandedGraph.springs);
  const beforeNonNeighbours = nonNeighbourMetrics(initialPoints, directSpringPairs, veryCloseThreshold);
  let maxSpringError = 0;
  let maxRepulsionDisplacement = 0;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const progress = iteration / Math.max(1, iterations - 1);
    const cooling = 0.18 + 0.82 * Math.pow(1 - progress, 1.2);
    const stepLimit = maxStep * cooling;
    maxSpringError = 0;
    maxRepulsionDisplacement = Math.max(maxRepulsionDisplacement, applyPointRepulsion(points, directSpringPairs, {
      strength: repulsionStrength,
      radius: repulsionRadius,
      softening: repulsionSoftening,
      stepLimit
    }));
    for (const spring of internalSprings) {
      maxSpringError = Math.max(maxSpringError, applySpringConstraint(pointById, spring, internalSpringStrength, stepLimit));
    }
    for (const spring of assemblySprings) {
      maxSpringError = Math.max(maxSpringError, applySpringConstraint(pointById, spring, assemblySpringStrength, stepLimit));
    }
    for (const spring of internalSprings) {
      maxSpringError = Math.max(maxSpringError, applySpringConstraint(pointById, spring, internalSpringStrength * 0.85, stepLimit));
    }
    applyWeakCentering(components, centeringStrength, stepLimit);
  }

  const solvedPoints = points.map((point) => ({ ...point }));
  const afterNonNeighbours = nonNeighbourMetrics(solvedPoints, directSpringPairs, veryCloseThreshold);
  const afterById = new Map(solvedPoints.map((point) => [point.id, point]));
  const closestNonNeighbourPairs = beforeNonNeighbours.closestPairs.map((pair) => ({
    pointA: pair.pointA,
    pointB: pair.pointB,
    beforeDistance: pair.distance,
    afterDistance: distance(afterById.get(pair.pointA), afterById.get(pair.pointB))
  }));
  const maxPointDisplacement = initialPoints.reduce((maximum, point) => Math.max(maximum, distance(point, afterById.get(point.id))), 0);
  const allFinite = solvedPoints.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  return {
    ...expandedGraph,
    points: solvedPoints,
    pointById: Object.fromEntries(solvedPoints.map((point) => [point.id, point])),
    solver: {
      type: 'expanded-point-spatial-relaxation',
      iterations,
      iterationsRun: iterations,
      internalSpringStrength,
      assemblySpringStrength,
      maxStep,
      maxSpringError,
      repulsionStrength,
      repulsionRadius,
      repulsionSoftening,
      centeringStrength,
      veryCloseThreshold,
      maxRepulsionDisplacement,
      diagnostics: {
        allFinite,
        segmentArcError: segmentArcMetrics(solvedPoints, expandedGraph.segments),
        assemblySpringError: assemblySpringMetrics(solvedPoints, expandedGraph.springs),
        minimumNonNeighbourDistanceBefore: beforeNonNeighbours.minimumDistance,
        minimumNonNeighbourDistanceAfter: afterNonNeighbours.minimumDistance,
        numberOfVeryCloseNonNeighbourPairsBefore: beforeNonNeighbours.veryClosePairCount,
        numberOfVeryCloseNonNeighbourPairsAfter: afterNonNeighbours.veryClosePairCount,
        closestNonNeighbourPairs,
        maxPointDisplacement,
        componentBoundingBoxBefore: componentBoundingBoxes(initialComponents),
        componentBoundingBoxAfter: componentBoundingBoxes(components)
      }
    }
  };
}
