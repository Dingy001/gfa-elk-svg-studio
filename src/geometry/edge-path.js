const f = (value) => Number(value.toFixed(3));

export function cubicPath({ p0, p1, p2, p3 }) {
  return `M ${f(p0.x)} ${f(p0.y)} C ${f(p1.x)} ${f(p1.y)} ${f(p2.x)} ${f(p2.y)} ${f(p3.x)} ${f(p3.y)}`;
}

export function linePath({ p0, p3 }) {
  return `M ${f(p0.x)} ${f(p0.y)} L ${f(p3.x)} ${f(p3.y)}`;
}
