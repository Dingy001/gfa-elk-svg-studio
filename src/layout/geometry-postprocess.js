import { buildGraphGeometry } from '../geometry/graph-geometry.js';

export function postprocessGeometry(graph, packedComponents, statistics, options = {}) {
  const centers = {};
  const warnings = [];
  for (const component of packedComponents) {
    for (const [segmentId, center] of Object.entries(component.centers)) {
      centers[segmentId] = { x: center.x + component.offsetX, y: center.y + component.offsetY };
    }
    if (component.warning) warnings.push(component.warning);
  }
  const geometry = buildGraphGeometry(graph, { centers }, { ...options, statistics });
  return { ...geometry, warnings };
}
