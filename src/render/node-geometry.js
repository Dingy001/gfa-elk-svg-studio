import { createOrientedNodeGeometry } from '../geometry/node-geometry.js';
import { DEFAULT_GEOMETRY_OPTIONS } from '../geometry/geometry-options.js';
import { calculateSegmentDrawnLengths, resolveNodeWidth, segmentBpLength } from '../geometry/node-scale.js';
import { multiply, normalize, perpendicular } from '../geometry/vector.js';

export const DEFAULT_NODE_GEOMETRY_OPTIONS = DEFAULT_GEOMETRY_OPTIONS;
export { calculateSegmentDrawnLengths, resolveNodeWidth, segmentBpLength };

export function createArrowNodeGeometry({ center, tangent, length, width, orientation, segmentId }) {
  const pairTangent = orientation === '+' ? normalize(tangent) : multiply(normalize(tangent), -1);
  const normal = perpendicular(pairTangent);
  const half = multiply(pairTangent, length / 2);
  const pair = {
    segmentId,
    center,
    tangent: pairTangent,
    normal,
    backboneStart: { x: center.x - half.x, y: center.y - half.y },
    backboneEnd: { x: center.x + half.x, y: center.y + half.y },
    strandOffset: 0,
    nodeWidth: width,
    drawnLength: length
  };
  return createOrientedNodeGeometry({ pair, orientation, options: { nodeWidth: width } });
}
