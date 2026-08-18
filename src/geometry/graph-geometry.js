import { estimateSegmentAngle } from '../layout/segment-angle.js';
import { buildSegmentPairs } from '../layout/segment-pair.js';
import { calculateGeometryBounds } from './bounding-box.js';
import { createAllEdgeGeometry, createAllSingleEdgeGeometry } from './edge-geometry.js';
import { resolveGeometryOptions } from './geometry-options.js';
import { createAllSingleNodeGeometry, createOrientedNodeGeometry } from './node-geometry.js';
import { add, distance, multiply, perpendicular } from './vector.js';

function orientationSign(orientation) {
  return orientation === '+' ? 1 : -1;
}

function approximatePort(basePair, center, axis, directionSign, orientation, kind) {
  const biologicalSign = directionSign * orientationSign(orientation);
  const portSign = kind === 'head' ? biologicalSign : -biologicalSign;
  return add(center, multiply(axis, basePair.drawnLength * portSign / 2));
}

function optimizeDirectionSigns(graphModel, basePairs, centers, axes, enabled) {
  const signs = Object.fromEntries(basePairs.map((pair) => [pair.segmentId, 1]));
  if (!enabled) return signs;
  const pairById = new Map(basePairs.map((pair) => [pair.segmentId, pair]));
  const incident = new Map(basePairs.map((pair) => [pair.segmentId, []]));
  for (const physical of graphModel.edgePairs) {
    const edge = physical.forwardEdge;
    if (edge.fromSegment === edge.toSegment) continue;
    incident.get(edge.fromSegment)?.push(edge);
    incident.get(edge.toSegment)?.push(edge);
  }
  const score = (segmentId, candidateSign) => (incident.get(segmentId) ?? []).reduce((sum, edge) => {
    const sourcePair = pairById.get(edge.fromSegment);
    const targetPair = pairById.get(edge.toSegment);
    const sourceSign = edge.fromSegment === segmentId ? candidateSign : signs[edge.fromSegment];
    const targetSign = edge.toSegment === segmentId ? candidateSign : signs[edge.toSegment];
    const source = approximatePort(sourcePair, centers[edge.fromSegment], axes[edge.fromSegment], sourceSign, edge.fromOrientation, 'head');
    const target = approximatePort(targetPair, centers[edge.toSegment], axes[edge.toSegment], targetSign, edge.toOrientation, 'tail');
    const separation = distance(source, target);
    return sum + separation * separation;
  }, 0);

  for (let iteration = 0; iteration < 8; iteration += 1) {
    let changed = false;
    for (const basePair of basePairs) {
      const current = signs[basePair.segmentId];
      if (score(basePair.segmentId, -current) + 1e-6 < score(basePair.segmentId, current)) {
        signs[basePair.segmentId] = -current;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return signs;
}

export function buildGraphGeometry(graphModel, pairsOrLayout, layoutOrOptions = {}, maybeOptions = {}) {
  const hasExplicitPairs = Array.isArray(pairsOrLayout);
  const elkLayout = hasExplicitPairs ? layoutOrOptions : pairsOrLayout;
  const options = hasExplicitPairs ? maybeOptions : layoutOrOptions;
  const settings = resolveGeometryOptions(options);
  const centers = elkLayout?.centers ?? elkLayout ?? {};
  const basePairs = (hasExplicitPairs ? pairsOrLayout : options.segmentPairs)
    ?? buildSegmentPairs(graphModel, { ...settings, statistics: options.statistics });
  const segmentPairs = {};
  const orientedNodes = {};
  const axes = {};
  for (const basePair of basePairs) {
    const angle = estimateSegmentAngle(basePair.segmentId, centers, graphModel, settings);
    axes[basePair.segmentId] = { x: Math.cos(angle), y: Math.sin(angle) };
  }
  const directionSigns = optimizeDirectionSigns(
    graphModel,
    basePairs,
    centers,
    axes,
    settings.optimizePortDirections
  );

  for (const basePair of basePairs) {
    const center = centers[basePair.segmentId] ?? { x: 0, y: 0 };
    const tangent = multiply(axes[basePair.segmentId], directionSigns[basePair.segmentId]);
    const angle = Math.atan2(tangent.y, tangent.x);
    const normal = perpendicular(tangent);
    const halfBackbone = multiply(tangent, basePair.drawnLength / 2);
    const pair = {
      ...basePair,
      elkX: center.x - basePair.elkWidth / 2,
      elkY: center.y - basePair.elkHeight / 2,
      center,
      centerX: center.x,
      centerY: center.y,
      angle,
      directionSign: directionSigns[basePair.segmentId],
      tangent,
      normal,
      backboneStart: add(center, multiply(halfBackbone, -1)),
      backboneEnd: add(center, halfBackbone),
      strandOffset: basePair.nodeWidth / 2 + settings.strandGap / 2
    };
    pair.backbone = { start: pair.backboneStart, end: pair.backboneEnd };
    pair.positiveGeometry = createOrientedNodeGeometry({ pair, orientation: '+', options: settings });
    pair.negativeGeometry = createOrientedNodeGeometry({ pair, orientation: '-', options: settings });
    pair.positive = pair.positiveGeometry.id;
    pair.negative = pair.negativeGeometry.id;
    segmentPairs[pair.segmentId] = pair;
    orientedNodes[pair.positiveGeometry.id] = pair.positiveGeometry;
    orientedNodes[pair.negativeGeometry.id] = pair.negativeGeometry;
  }

  const singleNodes = createAllSingleNodeGeometry(graphModel, segmentPairs, settings);
  for (const pair of Object.values(segmentPairs)) pair.singleGeometry = singleNodes[pair.segmentId];

  const geometry = { centers: { ...centers }, segmentPairs, orientedNodes, singleNodes, edges: [], singleEdges: [] };
  geometry.edges = createAllEdgeGeometry(graphModel, geometry, settings);
  geometry.singleEdges = createAllSingleEdgeGeometry(graphModel, geometry, settings);
  geometry.boundsDouble = calculateGeometryBounds(geometry, settings.graphPadding, 'orientedNodes', 'edges');
  geometry.boundsSingle = calculateGeometryBounds(geometry, settings.graphPadding, 'singleNodes', 'singleEdges');
  geometry.bounds = geometry.boundsDouble;
  return geometry;
}
