export function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function dataAttributes(attributes) {
  return Object.entries(attributes)
    .map(([name, value]) => {
      const kebabName = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      return `data-${kebabName}="${escapeXml(value)}"`;
    })
    .join(' ');
}

export function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(3)) : 0;
}

export function calculateBounds(layout, edgeGeometries = [], padding = 50) {
  const points = [];
  for (const node of Object.values(layout.orientedNodes ?? {})) {
    const pad = node.width + 18;
    points.push({ x: node.start.x - pad, y: node.start.y - pad }, { x: node.end.x + pad, y: node.end.y + pad });
  }
  for (const edge of edgeGeometries) points.push(...edge.boundsPoints);
  if (points.length === 0) return { x: 0, y: 0, width: 300, height: 180 };
  const minX = Math.min(...points.map((point) => point.x)) - padding;
  const minY = Math.min(...points.map((point) => point.y)) - padding;
  const maxX = Math.max(...points.map((point) => point.x)) + padding;
  const maxY = Math.max(...points.map((point) => point.y)) + padding;
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}
