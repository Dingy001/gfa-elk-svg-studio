import { resolveGeometryOptions } from './geometry-options.js';
import { cubicPath, linePath } from './edge-path.js';
import { getEdgePorts } from './ports.js';
import { createReversePairGeometry } from './reverse-pair-edge.js';
import { createSelfLoopGeometry } from './self-loop.js';
import { add, clamp, distance, multiply, normalize, perpendicular, subtract } from './vector.js';

export function createNormalEdgeGeometry(edge, ports, options) {
  const p0 = ports.sourcePort.position;
  const p3 = ports.targetPort.position;
  const portDistance = distance(p0, p3);
  let extension = clamp(portDistance * options.edgeCurvature, options.minEdgeExtension, options.maxEdgeExtension);
  extension = Math.max(extension, ports.sourceGeometry.width * 1.3, ports.targetGeometry.width * 1.3);
  if (portDistance < 40) extension = Math.min(extension, Math.max(4, portDistance * 0.5));
  let p1 = add(p0, multiply(ports.sourcePort.tangent, extension));
  let p2 = add(p3, multiply(ports.targetPort.tangent, -extension));

  if (options.edgePairOffset > 0) {
    const chordNormal = normalize(perpendicular(subtract(p3, p0)), ports.sourcePort.normal);
    const side = edge.id.endsWith(':reverse') ? -1 : 1;
    const shift = multiply(chordNormal, options.edgePairOffset * side);
    p1 = add(p1, shift);
    p2 = add(p2, shift);
  }
  const geometry = { id: edge.id, source: edge.from, target: edge.to, p0, p1, p2, p3, type: 'normal', extension };
  return { ...geometry, path: cubicPath(geometry), svgPath: cubicPath(geometry), boundsPoints: [p0, p1, p2, p3] };
}

function getSingleEdgePorts(edge, singleNodes) {
  const sourceGeometry = singleNodes[edge.fromSegment];
  const targetGeometry = singleNodes[edge.toSegment];
  if (!sourceGeometry || !targetGeometry) throw new Error(`Missing single geometry for edge ${edge.id}`);
  return {
    sourceGeometry,
    targetGeometry,
    sourcePort: sourceGeometry.ports[edge.fromOrientation].head,
    targetPort: targetGeometry.ports[edge.toOrientation].tail
  };
}

function createCompactJunctionEdgeGeometry(edge, ports, options, type) {
  const p0 = ports.sourcePort.position;
  const p3 = ports.targetPort.position;
  const portDistance = distance(p0, p3);
  const extension = Math.min(options.compactEdgeExtension, Math.max(3, portDistance * 0.38));
  let p1 = add(p0, multiply(ports.sourcePort.tangent, extension));
  let p2 = add(p3, multiply(ports.targetPort.tangent, -extension));
  if (portDistance < 0.75) {
    const loopNormal = normalize(ports.sourcePort.normal, perpendicular(ports.sourcePort.tangent));
    const lift = multiply(loopNormal, options.compactSelfLoopRadius);
    p1 = add(add(p0, multiply(ports.sourcePort.tangent, extension)), lift);
    p2 = add(add(p3, multiply(ports.targetPort.tangent, -extension)), lift);
  }
  const result = { id: edge.id, source: edge.from, target: edge.to, p0, p1, p2, p3, type, extension };
  const isCollapsed = portDistance < 0.75;
  const path = isCollapsed ? cubicPath(result) : linePath(result);
  return {
    ...result,
    path,
    svgPath: path,
    pathMode: isCollapsed ? 'loop' : 'straight',
    boundsPoints: isCollapsed ? [p0, p1, p2, p3] : [p0, p3]
  };
}

export function createSingleEdgeGeometry(edgePair, geometry, graph, options = {}) {
  const settings = resolveGeometryOptions(options);
  const biologicalEdge = edgePair.forwardEdge;
  const edge = {
    ...biologicalEdge,
    id: `single:${edgePair.id}`,
    from: biologicalEdge.fromSegment,
    to: biologicalEdge.toSegment,
    orientedFrom: biologicalEdge.from,
    orientedTo: biologicalEdge.to,
    physicalEdgeId: edgePair.id
  };
  const ports = getSingleEdgePorts(edge, geometry.singleNodes);
  let result;
  const type = biologicalEdge.from === biologicalEdge.to
    ? 'self-loop'
    : (edge.fromSegment === edge.toSegment ? 'reverse-pair' : 'normal');
  if (settings.singleJunctionGeometry) {
    result = createCompactJunctionEdgeGeometry(edge, ports, settings, type);
  } else if (biologicalEdge.from === biologicalEdge.to) {
    result = createSelfLoopGeometry(edge, ports, geometry.segmentPairs[edge.fromSegment], graph, geometry.centers, settings);
  } else if (edge.fromSegment === edge.toSegment) {
    result = createReversePairGeometry(edge, ports, geometry.segmentPairs[edge.fromSegment], settings);
  } else {
    result = createNormalEdgeGeometry(edge, ports, settings);
  }
  return {
    ...result,
    pairId: edgePair.id,
    physicalEdgeId: edgePair.id,
    orientedFrom: biologicalEdge.from,
    orientedTo: biologicalEdge.to,
    cigar: edgePair.cigar
  };
}

export function createEdgeGeometry(edge, geometry, graph, options = {}) {
  const settings = resolveGeometryOptions(options);
  const ports = getEdgePorts(edge, geometry.orientedNodes);
  if (edge.from === edge.to) {
    return createSelfLoopGeometry(edge, ports, geometry.segmentPairs[edge.fromSegment], graph, geometry.centers, settings);
  }
  if (edge.fromSegment === edge.toSegment) {
    return createReversePairGeometry(edge, ports, geometry.segmentPairs[edge.fromSegment], settings);
  }
  return createNormalEdgeGeometry(edge, ports, settings);
}

export function createAllEdgeGeometry(graph, geometry, options = {}) {
  return graph.edges.map((edge) => createEdgeGeometry(edge, geometry, graph, options));
}

export function createAllSingleEdgeGeometry(graph, geometry, options = {}) {
  return graph.edgePairs.map((edgePair) => createSingleEdgeGeometry(edgePair, geometry, graph, options));
}
