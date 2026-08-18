const zero = Object.freeze({ x: 0, y: 0 });

export function addPoints(...points) {
  return points.reduce((sum, point) => ({ x: sum.x + (point?.x ?? 0), y: sum.y + (point?.y ?? 0) }), { ...zero });
}

export function cubicPath({ p0, p1, p2, p3 }) {
  const format = (value) => Number(value.toFixed(3));
  return `M ${format(p0.x)} ${format(p0.y)} C ${format(p1.x)} ${format(p1.y)} ${format(p2.x)} ${format(p2.y)} ${format(p3.x)} ${format(p3.y)}`;
}

export function buildDraggedEdgeGeometry(edge, sourceOffset = zero, targetOffset = zero, controlOffset = zero) {
  const geometry = {
    ...edge,
    p0: addPoints(edge.p0, sourceOffset),
    p1: addPoints(edge.p1, sourceOffset, controlOffset),
    p2: addPoints(edge.p2, targetOffset, controlOffset),
    p3: addPoints(edge.p3, targetOffset)
  };
  return { ...geometry, path: cubicPath(geometry) };
}
