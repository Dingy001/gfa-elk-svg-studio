export const COLOR_PALETTES = Object.freeze({
  bandage: ['#5cc8a1', '#8f5bd3', '#d2675e', '#d8c953', '#5aa6ce', '#ca5aa0', '#6e8f2a', '#cf835e', '#5c6fd0'],
  vivid: ['#00a6fb', '#f26419', '#6a4c93', '#2ec4b6', '#e71d36', '#ff9f1c', '#3a86ff', '#8338ec', '#43aa8b'],
  pastel: ['#89c2d9', '#ffafcc', '#bde0fe', '#cdb4db', '#a8dadc', '#f6bd60', '#84a59d', '#f28482', '#90be6d'],
  cool: ['#277da1', '#4d908e', '#577590', '#43aa8b', '#5e60ce', '#5390d9', '#48bfe3', '#56cfe1', '#64dfdf']
});

export function stableColorIndex(value, size) {
  let hash = 2166136261;
  for (const character of String(value ?? '')) hash = Math.imul(hash ^ character.codePointAt(0), 16777619) >>> 0;
  return size > 0 ? hash % size : 0;
}

function parseHex(color) {
  const match = /^#([0-9a-f]{6})$/i.exec(color ?? '');
  if (!match) return [92, 111, 208];
  return [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16));
}

export function interpolateHexColor(low, high, fraction) {
  const start = parseHex(low);
  const end = parseHex(high);
  const amount = Math.max(0, Math.min(1, Number(fraction) || 0));
  return `#${start.map((channel, index) => Math.round(channel + (end[index] - channel) * amount).toString(16).padStart(2, '0')).join('')}`;
}

export function resolveVisualColor(segment, style, depthRange = { min: 0, max: 1 }) {
  if (style.colorMode === 'uniform') return style.uniformColor;
  if (style.colorMode === 'depth') {
    const span = Math.max(1e-9, depthRange.max - depthRange.min);
    return interpolateHexColor(style.depthLowColor, style.depthHighColor, (Number(segment?.depth) - depthRange.min) / span);
  }
  const palette = style.palette?.length ? style.palette : COLOR_PALETTES.bandage;
  return palette[stableColorIndex(segment?.id, palette.length)];
}
