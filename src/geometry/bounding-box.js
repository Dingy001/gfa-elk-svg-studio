import { add, multiply } from './vector.js';

export function calculateGeometryBounds(geometry, padding = 50, nodeCollection = 'orientedNodes', edgeCollection = 'edges') {
  const points = [];
  for (const node of Object.values(geometry[nodeCollection] ?? {})) {
    const halfWidth = node.width / 2 + 3;
    if (Array.isArray(node.boundsPoints)) {
      for (const point of node.boundsPoints) {
        points.push(
          { x: point.x - halfWidth, y: point.y - halfWidth },
          { x: point.x + halfWidth, y: point.y + halfWidth }
        );
      }
      continue;
    }
    points.push(
      add(node.centerlineStart, multiply(node.normal, halfWidth)),
      add(node.centerlineStart, multiply(node.normal, -halfWidth)),
      add(node.centerlineEnd, multiply(node.normal, halfWidth)),
      add(node.centerlineEnd, multiply(node.normal, -halfWidth))
    );
  }
  for (const edge of geometry[edgeCollection] ?? []) points.push(edge.p0, edge.p1, edge.p2, edge.p3);
  if (points.length === 0) return { x: 0, y: 0, width: 300, height: 180 };
  const minX = Math.min(...points.map((point) => point.x)) - padding;
  const minY = Math.min(...points.map((point) => point.y)) - padding;
  const maxX = Math.max(...points.map((point) => point.x)) + padding;
  const maxY = Math.max(...points.map((point) => point.y)) + padding;
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
