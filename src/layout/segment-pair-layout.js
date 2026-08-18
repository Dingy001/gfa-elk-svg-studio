import { buildGraphGeometry } from '../geometry/graph-geometry.js';

export function buildSegmentPairGeometry(graph, centers, statistics, options = {}) {
  const geometry = buildGraphGeometry(graph, { centers }, { ...options, statistics });
  return { segmentPairs: geometry.segmentPairs, orientedNodes: geometry.orientedNodes };
}
