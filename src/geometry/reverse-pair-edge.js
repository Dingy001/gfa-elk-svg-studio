import { cubicPath } from './edge-path.js';
import { add, multiply, project } from './vector.js';

export function createReversePairGeometry(edge, ports, pair, options) {
  const p0 = ports.sourcePort.position;
  const p3 = ports.targetPort.position;
  const averageProjection = (project(p0, pair.center, pair.tangent) + project(p3, pair.center, pair.tangent)) / 2;
  const outerDirection = multiply(pair.tangent, averageProjection >= 0 ? 1 : -1);
  const extension = Math.max(options.reversePairExtension, pair.nodeWidth * 2);
  const p1 = add(p0, multiply(outerDirection, extension));
  const p2 = add(p3, multiply(outerDirection, extension));
  const geometry = { id: edge.id, source: edge.from, target: edge.to, p0, p1, p2, p3, type: 'reverse-pair', side: averageProjection >= 0 ? 1 : -1 };
  return { ...geometry, path: cubicPath(geometry), svgPath: cubicPath(geometry), boundsPoints: [p0, p1, p2, p3] };
}
