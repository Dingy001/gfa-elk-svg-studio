import { add, multiply } from './vector.js';

const f = (value) => Number(value.toFixed(3));
const p = (point) => `${f(point.x)} ${f(point.y)}`;

export function createDirectionalCapsulePath({ tail, head, tangent, normal, width, tipLength, tailRoundRadius }) {
  const halfWidth = Math.max(1, width / 2);
  const safeTip = Math.min(Math.max(0, tipLength), Math.max(0, Math.hypot(head.x - tail.x, head.y - tail.y) * 0.25));
  const round = Math.min(Math.max(0, tailRoundRadius), halfWidth);
  const shoulder = add(head, multiply(tangent, -safeTip));
  const tailInset = add(tail, multiply(tangent, round));
  const tailTop = add(tailInset, multiply(normal, halfWidth));
  const tailBottom = add(tailInset, multiply(normal, -halfWidth));
  const shoulderTop = add(shoulder, multiply(normal, halfWidth));
  const shoulderBottom = add(shoulder, multiply(normal, -halfWidth));
  const tailTopControl = add(tail, multiply(normal, halfWidth));
  const tailBottomControl = add(tail, multiply(normal, -halfWidth));

  return [
    `M ${p(tail)}`,
    `C ${p(tailTopControl)} ${p(add(tailTop, multiply(tangent, -round * 0.35)))} ${p(tailTop)}`,
    `L ${p(shoulderTop)}`,
    `L ${p(head)}`,
    `L ${p(shoulderBottom)}`,
    `L ${p(tailBottom)}`,
    `C ${p(add(tailBottom, multiply(tangent, -round * 0.35)))} ${p(tailBottomControl)} ${p(tail)}`,
    'Z'
  ].join(' ');
}

export function createRoundedCapsulePath({ start, end, tangent, normal, width }) {
  const halfWidth = Math.max(1, width / 2);
  const radius = Math.min(halfWidth, Math.hypot(end.x - start.x, end.y - start.y) / 2);
  const startInset = add(start, multiply(tangent, radius));
  const endInset = add(end, multiply(tangent, -radius));
  const startTop = add(startInset, multiply(normal, halfWidth));
  const startBottom = add(startInset, multiply(normal, -halfWidth));
  const endTop = add(endInset, multiply(normal, halfWidth));
  const endBottom = add(endInset, multiply(normal, -halfWidth));
  const startTopControl = add(start, multiply(normal, halfWidth));
  const startBottomControl = add(start, multiply(normal, -halfWidth));
  const endTopControl = add(end, multiply(normal, halfWidth));
  const endBottomControl = add(end, multiply(normal, -halfWidth));

  return [
    `M ${p(start)}`,
    `C ${p(startTopControl)} ${p(add(startTop, multiply(tangent, -radius * 0.35)))} ${p(startTop)}`,
    `L ${p(endTop)}`,
    `C ${p(add(endTop, multiply(tangent, radius * 0.35)))} ${p(endTopControl)} ${p(end)}`,
    `C ${p(endBottomControl)} ${p(add(endBottom, multiply(tangent, radius * 0.35)))} ${p(endBottom)}`,
    `L ${p(startBottom)}`,
    `C ${p(add(startBottom, multiply(tangent, -radius * 0.35)))} ${p(startBottomControl)} ${p(start)}`,
    'Z'
  ].join(' ');
}

export function createQuadraticSegmentPath({ start, control, end }) {
  return `M ${p(start)} Q ${p(control)} ${p(end)}`;
}

export function createPolylineSegmentPath(points) {
  if (!Array.isArray(points) || points.length === 0) return '';
  return [`M ${p(points[0])}`, ...points.slice(1).map((point) => `L ${p(point)}`)].join(' ');
}

export function createSmoothSegmentPath(points, smoothing = 0.78) {
  if (!Array.isArray(points) || points.length === 0) return '';
  if (points.length === 1) return `M ${p(points[0])}`;
  const tension = Math.max(0, Math.min(1, Number(smoothing) || 0)) / 6;
  const commands = [`M ${p(points[0])}`];
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const start = points[index];
    const end = points[index + 1];
    const next = points[Math.min(points.length - 1, index + 2)];
    const firstControl = add(start, multiply({ x: end.x - previous.x, y: end.y - previous.y }, tension));
    const secondControl = add(end, multiply({ x: start.x - next.x, y: start.y - next.y }, tension));
    commands.push(`C ${p(firstControl)} ${p(secondControl)} ${p(end)}`);
  }
  return commands.join(' ');
}
