import { dot, multiply, normalize, subtract } from '../geometry/vector.js';

function canonicalizeAxis(axis) {
  let result = normalize(axis);
  if (result.x < -1e-9 || (Math.abs(result.x) < 1e-9 && result.y < 0)) result = multiply(result, -1);
  return result;
}

function widestAxis(vectors) {
  if (vectors.length === 0) return { x: 1, y: 0 };
  if (vectors.length === 1) return vectors[0];
  let bestPair = null;
  let smallestDot = Infinity;
  for (let first = 0; first < vectors.length; first += 1) {
    for (let second = first + 1; second < vectors.length; second += 1) {
      const pairDot = dot(vectors[first], vectors[second]);
      if (pairDot < smallestDot) {
        smallestDot = pairDot;
        bestPair = [vectors[first], vectors[second]];
      }
    }
  }
  const axis = bestPair ? subtract(bestPair[0], bestPair[1]) : vectors[0];
  if (Math.hypot(axis.x, axis.y) < 1e-7) {
    return vectors.reduce((longest, vector) => Math.hypot(vector.x, vector.y) > Math.hypot(longest.x, longest.y) ? vector : longest, vectors[0]);
  }
  return axis;
}

export function estimateSegmentAngle(segmentId, centers, graph, options = {}) {
  if (options.rotateSegments === false) return 0;
  const center = centers[segmentId];
  if (!center) return 0;
  const neighbours = new Set();
  for (const pair of graph.edgePairs) {
    const edge = pair.forwardEdge;
    if (edge.fromSegment === segmentId && edge.toSegment !== segmentId) neighbours.add(edge.toSegment);
    if (edge.toSegment === segmentId && edge.fromSegment !== segmentId) neighbours.add(edge.fromSegment);
  }
  const vectors = [...neighbours]
    .map((id) => centers[id])
    .filter(Boolean)
    .map((neighbour) => normalize(subtract(neighbour, center)));
  const tangent = canonicalizeAxis(widestAxis(vectors));
  return Math.atan2(tangent.y, tangent.x);
}
