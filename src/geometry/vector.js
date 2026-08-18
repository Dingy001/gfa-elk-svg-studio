const FALLBACK = Object.freeze({ x: 1, y: 0 });

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const multiply = (vector, scalar) => ({ x: vector.x * scalar, y: vector.y * scalar });
export const length = (vector) => Math.hypot(vector.x, vector.y);
export const distance = (a, b) => length(subtract(a, b));
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const perpendicular = (vector) => ({ x: -vector.y, y: vector.x });

export function normalize(vector, fallback = FALLBACK) {
  const magnitude = length(vector);
  if (!Number.isFinite(magnitude) || magnitude < 1e-9) return { ...fallback };
  return { x: vector.x / magnitude, y: vector.y / magnitude };
}

export function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function project(point, origin, axis) {
  return dot(subtract(point, origin), axis);
}

export function isFinitePoint(point) {
  return Number.isFinite(point?.x) && Number.isFinite(point?.y);
}
