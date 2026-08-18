import { cubicPath } from './edge-path.js';
import { add, dot, multiply, normalize, subtract } from './vector.js';

export function chooseLoopSide(pair, graph, centers) {
  let positiveDensity = 0;
  let negativeDensity = 0;
  const neighbours = new Set();
  for (const edgePair of graph.edgePairs) {
    const edge = edgePair.forwardEdge;
    if (edge.fromSegment === pair.segmentId && edge.toSegment !== pair.segmentId) neighbours.add(edge.toSegment);
    if (edge.toSegment === pair.segmentId && edge.fromSegment !== pair.segmentId) neighbours.add(edge.fromSegment);
  }
  for (const neighbourId of neighbours) {
    const neighbour = centers[neighbourId];
    if (!neighbour) continue;
    const side = dot(normalize(subtract(neighbour, pair.center)), pair.normal);
    if (side >= 0) positiveDensity += Math.abs(side);
    else negativeDensity += Math.abs(side);
  }
  return positiveDensity <= negativeDensity ? 1 : -1;
}

export function createSelfLoopGeometry(edge, ports, pair, graph, centers, options) {
  const orientationSpread = edge.fromOrientation === '+' ? 1 : -1;
  const side = chooseLoopSide(pair, graph, centers) * orientationSpread;
  const loopNormal = multiply(pair.normal, side);
  const radius = Math.max(options.selfLoopRadius, pair.drawnLength * 0.35);
  const tangentReach = Math.max(options.minEdgeExtension, pair.nodeWidth * 1.5);
  const p0 = ports.sourcePort.position;
  const p3 = ports.targetPort.position;
  const p1 = add(add(p0, multiply(ports.sourcePort.tangent, tangentReach)), multiply(loopNormal, radius));
  const p2 = add(add(p3, multiply(ports.targetPort.tangent, -tangentReach)), multiply(loopNormal, radius));
  const geometry = { id: edge.id, source: edge.from, target: edge.to, p0, p1, p2, p3, type: 'self-loop', side };
  return { ...geometry, path: cubicPath(geometry), svgPath: cubicPath(geometry), boundsPoints: [p0, p1, p2, p3] };
}
