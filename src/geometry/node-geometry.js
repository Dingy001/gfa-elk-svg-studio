import { resolveGeometryOptions } from './geometry-options.js';
import { createDirectionalCapsulePath, createPolylineSegmentPath, createQuadraticSegmentPath, createRoundedCapsulePath, createSmoothSegmentPath } from './node-path.js';
import { junctionRouteTrimLength } from './route-trim.js';
import { add, distance, multiply, normalize, perpendicular, subtract } from './vector.js';

export function createOrientedNodeGeometry({ pair, orientation, options = {} }) {
  const settings = resolveGeometryOptions(options);
  const canonicalTangent = normalize(pair.tangent);
  const canonicalNormal = normalize(pair.normal, perpendicular(canonicalTangent));
  const offsetDirection = orientation === '+' ? 1 : -1;
  const offset = multiply(canonicalNormal, pair.strandOffset * offsetDirection);
  const centerlineStart = add(pair.backboneStart, offset);
  const centerlineEnd = add(pair.backboneEnd, offset);
  const center = add(pair.center, offset);
  const biologicalTangent = orientation === '+' ? canonicalTangent : multiply(canonicalTangent, -1);
  const outwardNormal = orientation === '+' ? canonicalNormal : multiply(canonicalNormal, -1);
  const tail = orientation === '+' ? centerlineStart : centerlineEnd;
  const head = orientation === '+' ? centerlineEnd : centerlineStart;
  const normal = normalize(perpendicular(biologicalTangent));
  const ports = {
    tail: { position: tail, tangent: biologicalTangent, normal: outwardNormal, kind: 'tail' },
    head: { position: head, tangent: biologicalTangent, normal: outwardNormal, kind: 'head' }
  };
  const svgPath = createDirectionalCapsulePath({
    tail,
    head,
    tangent: biologicalTangent,
    normal,
    width: pair.nodeWidth,
    tipLength: settings.arrowTipLength,
    tailRoundRadius: settings.tailRoundRadius
  });

  return {
    id: `${pair.segmentId}${orientation}`,
    segmentId: pair.segmentId,
    orientation,
    center,
    centerlineStart,
    centerlineEnd,
    tail,
    head,
    tailTangent: biologicalTangent,
    headTangent: biologicalTangent,
    normal,
    outwardNormal,
    ports,
    width: pair.nodeWidth,
    length: pair.drawnLength,
    svgPath,
    points: [tail, head],
    start: tail,
    end: head,
    tangentStart: biologicalTangent,
    tangentEnd: biologicalTangent
  };
}

export function createSingleNodeGeometry({ pair }) {
  const tangent = normalize(pair.tangent);
  const normal = normalize(pair.normal, perpendicular(tangent));
  const start = pair.backboneStart;
  const end = pair.backboneEnd;
  const reverseTangent = multiply(tangent, -1);
  const ports = {
    '+': {
      tail: { position: start, tangent, normal, kind: 'tail' },
      head: { position: end, tangent, normal, kind: 'head' }
    },
    '-': {
      tail: { position: end, tangent: reverseTangent, normal: multiply(normal, -1), kind: 'tail' },
      head: { position: start, tangent: reverseTangent, normal: multiply(normal, -1), kind: 'head' }
    }
  };
  return {
    id: pair.segmentId,
    segmentId: pair.segmentId,
    orientation: 'single',
    center: pair.center,
    centerlineStart: start,
    centerlineEnd: end,
    start,
    end,
    tangentStart: tangent,
    tangentEnd: tangent,
    tangent,
    normal,
    outwardNormal: normal,
    ports,
    width: pair.nodeWidth,
    length: pair.drawnLength,
    svgPath: createRoundedCapsulePath({ start, end, tangent, normal, width: pair.nodeWidth }),
    points: [start, end]
  };
}

class EndpointUnion {
  constructor(keys) {
    this.parent = new Map(keys.map((key) => [key, key]));
  }

  find(key) {
    const parent = this.parent.get(key);
    if (parent === key) return key;
    const root = this.find(parent);
    this.parent.set(key, root);
    return root;
  }

  union(first, second) {
    const firstRoot = this.find(first);
    const secondRoot = this.find(second);
    if (firstRoot !== secondRoot) this.parent.set(secondRoot, firstRoot);
  }
}

const endpointKey = (segmentId, kind) => `${segmentId}:${kind}`;
const sourceEndpointKind = (orientation) => orientation === '+' ? 'end' : 'start';
const targetEndpointKind = (orientation) => orientation === '+' ? 'start' : 'end';

function junctionEndpointPositions(graph, segmentPairs, settings) {
  const keys = Object.values(segmentPairs).flatMap((pair) => [endpointKey(pair.segmentId, 'start'), endpointKey(pair.segmentId, 'end')]);
  const union = new EndpointUnion(keys);
  const connected = new Set();
  for (const physical of graph.edgePairs) {
    const edge = physical.forwardEdge;
    const source = endpointKey(edge.fromSegment, sourceEndpointKind(edge.fromOrientation));
    const target = endpointKey(edge.toSegment, targetEndpointKind(edge.toOrientation));
    union.union(source, target);
    connected.add(source);
    connected.add(target);
  }

  const anchors = new Map();
  for (const pair of Object.values(segmentPairs)) {
    anchors.set(endpointKey(pair.segmentId, 'start'), pair.backboneStart);
    anchors.set(endpointKey(pair.segmentId, 'end'), pair.backboneEnd);
  }
  const groups = new Map();
  for (const key of keys) {
    const root = union.find(key);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(key);
  }

  const positions = new Map();
  for (const members of groups.values()) {
    if (members.length === 1 && !connected.has(members[0])) {
      positions.set(members[0], anchors.get(members[0]));
      continue;
    }
    const junction = multiply(members.reduce((sum, key) => add(sum, anchors.get(key)), { x: 0, y: 0 }), 1 / members.length);
    members.forEach((key, index) => {
      const [segmentId, kind] = key.split(/:(?=[^:]+$)/);
      const pair = segmentPairs[segmentId];
      const fallbackSign = kind === 'start' ? -1 : 1;
      const fallback = multiply(pair.tangent, fallbackSign);
      let direction = normalize(subtract(anchors.get(key), junction), fallback);
      if (members.length > 1 && Math.hypot(anchors.get(key).x - junction.x, anchors.get(key).y - junction.y) < 1e-7) {
        const angle = (Math.PI * 2 * index) / members.length;
        direction = { x: Math.cos(angle), y: Math.sin(angle) };
      }
      positions.set(key, add(junction, multiply(direction, settings.junctionRadius)));
    });
  }
  return positions;
}

function createJunctionSingleNodeGeometry(pair, endpointPositions) {
  const start = endpointPositions.get(endpointKey(pair.segmentId, 'start')) ?? pair.backboneStart;
  const end = endpointPositions.get(endpointKey(pair.segmentId, 'end')) ?? pair.backboneEnd;
  const control = subtract(multiply(pair.center, 2), multiply(add(start, end), 0.5));
  const tangentStart = normalize(subtract(control, start), pair.tangent);
  const tangentEnd = normalize(subtract(end, control), pair.tangent);
  const reverseStart = multiply(tangentStart, -1);
  const reverseEnd = multiply(tangentEnd, -1);
  const normal = normalize(perpendicular(normalize(add(tangentStart, tangentEnd), pair.tangent)));
  const ports = {
    '+': {
      tail: { position: start, tangent: tangentStart, normal, kind: 'tail' },
      head: { position: end, tangent: tangentEnd, normal, kind: 'head' }
    },
    '-': {
      tail: { position: end, tangent: reverseEnd, normal: multiply(normal, -1), kind: 'tail' },
      head: { position: start, tangent: reverseStart, normal: multiply(normal, -1), kind: 'head' }
    }
  };
  return {
    id: pair.segmentId,
    segmentId: pair.segmentId,
    orientation: 'single',
    center: pair.center,
    centerlineStart: start,
    centerlineEnd: end,
    start,
    end,
    control,
    tangentStart,
    tangentEnd,
    tangent: normalize(add(tangentStart, tangentEnd), pair.tangent),
    normal,
    outwardNormal: normal,
    ports,
    width: pair.nodeWidth,
    length: pair.drawnLength,
    svgPath: createQuadraticSegmentPath({ start, control, end }),
    points: [start, control, end],
    boundsPoints: [start, control, end],
    renderAsStroke: true
  };
}

function pathMidpoint(points) {
  const lengths = points.slice(1).map((point, index) => distance(points[index], point));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  if (total < 1e-9) return { ...points[0] };
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index]) {
      const fraction = lengths[index] < 1e-9 ? 0 : remaining / lengths[index];
      return add(points[index], multiply(subtract(points[index + 1], points[index]), fraction));
    }
    remaining -= lengths[index];
  }
  return { ...points.at(-1) };
}

function polylineArcLength(points) {
  return points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
}

function createRoutedSingleNodeGeometry(pair, rawRoute, settings) {
  const finiteRoute = rawRoute.filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
  if (finiteRoute.length < 2) return createSingleNodeGeometry({ pair });
  const startDirection = normalize(subtract(finiteRoute[1], finiteRoute[0]), pair.tangent);
  const endInwardDirection = normalize(subtract(finiteRoute.at(-2), finiteRoute.at(-1)), multiply(pair.tangent, -1));
  const endpointDistance = distance(finiteRoute[0], finiteRoute.at(-1));
  const trimLength = finiteRoute[0] === finiteRoute.at(-1)
    ? settings.junctionRadius
    : junctionRouteTrimLength(endpointDistance, settings.junctionRadius);
  const start = add(finiteRoute[0], multiply(startDirection, trimLength));
  const end = add(finiteRoute.at(-1), multiply(endInwardDirection, trimLength));
  const points = [start, ...finiteRoute.slice(1, -1), end].filter((point, index, all) => index === 0 || distance(point, all[index - 1]) > 1e-6);
  if (points.length < 2) return createSingleNodeGeometry({ pair });
  const tangentStart = normalize(subtract(points[1], points[0]), pair.tangent);
  const tangentEnd = normalize(subtract(points.at(-1), points.at(-2)), pair.tangent);
  const averageTangent = normalize(add(tangentStart, tangentEnd), pair.tangent);
  const normal = normalize(perpendicular(averageTangent));
  const reverseStart = multiply(tangentStart, -1);
  const reverseEnd = multiply(tangentEnd, -1);
  const ports = {
    '+': {
      tail: { position: start, tangent: tangentStart, normal, kind: 'tail' },
      head: { position: end, tangent: tangentEnd, normal, kind: 'head' }
    },
    '-': {
      tail: { position: end, tangent: reverseEnd, normal: multiply(normal, -1), kind: 'tail' },
      head: { position: start, tangent: reverseStart, normal: multiply(normal, -1), kind: 'head' }
    }
  };
  const center = pathMidpoint(points);
  const strokeWidth = pair.nodeWidth * settings.singleNodeWidthScale;
  const visibleCenterlineArc = polylineArcLength(points);
  return {
    id: pair.segmentId,
    segmentId: pair.segmentId,
    orientation: 'single',
    center,
    centerlineStart: start,
    centerlineEnd: end,
    start,
    end,
    tangentStart,
    tangentEnd,
    tangent: averageTangent,
    normal,
    outwardNormal: normal,
    ports,
    width: strokeWidth,
    length: visibleCenterlineArc,
    drawnLength: pair.drawnLength,
    svgPath: createSmoothSegmentPath(points, settings.singleCurveSmoothing),
    points,
    routePoints: points,
    fullRoutePoints: finiteRoute,
    fullRouteArc: polylineArcLength(finiteRoute),
    startTrimLength: trimLength,
    endTrimLength: trimLength,
    visibleCenterlineArc,
    boundsPoints: points,
    renderAsStroke: true,
    routeMode: 'deterministic-junction-spring'
  };
}

function createExpandedSingleNodeGeometry(pair, expandedLayout, settings) {
  const expandedPoints = expandedLayout.points
    .filter((point) => point.segmentId === pair.segmentId && Number.isFinite(point.x) && Number.isFinite(point.y))
    .sort((first, second) => first.index - second.index);
  if (expandedPoints.length < 2) return null;
  const points = expandedPoints.map((point) => ({ x: point.x, y: point.y }));
  const start = points[0];
  const end = points.at(-1);
  const tangentStart = normalize(subtract(points[1], start), pair.tangent);
  const tangentEnd = normalize(subtract(end, points.at(-2)), pair.tangent);
  const averageTangent = normalize(add(tangentStart, tangentEnd), pair.tangent);
  const normal = normalize(perpendicular(averageTangent));
  const reverseStart = multiply(tangentStart, -1);
  const reverseEnd = multiply(tangentEnd, -1);
  const ports = {
    '+': {
      tail: { position: start, tangent: tangentStart, normal, kind: 'tail' },
      head: { position: end, tangent: tangentEnd, normal, kind: 'head' }
    },
    '-': {
      tail: { position: end, tangent: reverseEnd, normal: multiply(normal, -1), kind: 'tail' },
      head: { position: start, tangent: reverseStart, normal: multiply(normal, -1), kind: 'head' }
    }
  };
  const centerlineArc = polylineArcLength(points);
  const renderPathMode = ['polyline', 'smooth'].includes(settings.renderPathMode)
    ? settings.renderPathMode
    : 'polyline';
  const svgPath = renderPathMode === 'smooth'
    ? createSmoothSegmentPath(points, settings.singleCurveSmoothing)
    : createPolylineSegmentPath(points);
  return {
    id: pair.segmentId,
    segmentId: pair.segmentId,
    orientation: 'single',
    center: pathMidpoint(points),
    centerlineStart: start,
    centerlineEnd: end,
    start,
    end,
    tangentStart,
    tangentEnd,
    tangent: averageTangent,
    normal,
    outwardNormal: normal,
    ports,
    width: pair.nodeWidth * settings.singleNodeWidthScale,
    length: centerlineArc,
    drawnLength: pair.drawnLength,
    svgPath,
    points,
    routePoints: points,
    fullRoutePoints: points,
    fullRouteArc: centerlineArc,
    startTrimLength: 0,
    endTrimLength: 0,
    visibleCenterlineArc: centerlineArc,
    boundsPoints: points,
    expandedPointIds: expandedPoints.map((point) => point.id),
    renderPathMode,
    renderAsStroke: true,
    routeMode: 'expanded-point-spatial-relaxation'
  };
}

export function createAllSingleNodeGeometry(graph, segmentPairs, options = {}) {
  const settings = resolveGeometryOptions(options);
  if (settings.expandedLayout?.points) {
    return Object.fromEntries(Object.values(segmentPairs).map((pair) => {
      const geometry = createExpandedSingleNodeGeometry(pair, settings.expandedLayout, settings)
        ?? createRoutedSingleNodeGeometry(pair, settings.junctionLayout?.routes?.[pair.segmentId] ?? [], settings);
      return [pair.segmentId, geometry];
    }));
  }
  if (settings.junctionLayout?.routes) {
    return Object.fromEntries(Object.values(segmentPairs).map((pair) => [
      pair.segmentId,
      createRoutedSingleNodeGeometry(pair, settings.junctionLayout.routes[pair.segmentId] ?? [], settings)
    ]));
  }
  if (!settings.singleJunctionGeometry) {
    return Object.fromEntries(Object.values(segmentPairs).map((pair) => [pair.segmentId, createSingleNodeGeometry({ pair })]));
  }
  const endpointPositions = junctionEndpointPositions(graph, segmentPairs, settings);
  return Object.fromEntries(Object.values(segmentPairs).map((pair) => [
    pair.segmentId,
    createJunctionSingleNodeGeometry(pair, endpointPositions)
  ]));
}
