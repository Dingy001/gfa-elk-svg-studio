export function junctionRouteTrimLength(endpointDistance, junctionRadius) {
  const distance = Math.max(0, Number(endpointDistance) || 0);
  const radius = Math.max(0, Number(junctionRadius) || 0);
  if (distance < 1e-9) return radius;
  return Math.min(radius, Math.max(2, distance / 3));
}

export function junctionCenterDistanceForVisibleLength(visibleLength, junctionRadius) {
  const target = Math.max(0, Number(visibleLength) || 0);
  const radius = Math.max(0, Number(junctionRadius) || 0);
  let lower = 0;
  let upper = Math.max(target + radius * 2 + 4, target * 3 + 6, 1);
  const visibleFromDistance = (distance) => distance - junctionRouteTrimLength(distance, radius) * 2;
  while (visibleFromDistance(upper) < target) upper *= 2;
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const midpoint = (lower + upper) / 2;
    if (visibleFromDistance(midpoint) < target) lower = midpoint;
    else upper = midpoint;
  }
  return upper;
}
