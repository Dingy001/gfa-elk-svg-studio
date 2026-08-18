export const DEFAULT_COLOR_OPTIONS = Object.freeze({
  depthColorMode: 'auto',
  depthMin: 0,
  depthMax: 100,
  lowDepthColor: '#38bdf8',
  highDepthColor: '#f97316',
  defaultNodeColor: '#74c69d',
  positiveNodeColor: '#2a9d8f',
  negativeNodeColor: '#52b788',
  nodeColorMode: 'depth',
  categoricalPalette: ['#5cc8a1', '#8f5bd3', '#d2675e', '#d8c953', '#5aa6ce', '#ca5aa0', '#6e8f2a', '#cf835e', '#5c6fd0']
});

function parseHex(color) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color ?? '');
  if (!match) return null;
  const raw = match[1].length === 3 ? [...match[1]].map((value) => value + value).join('') : match[1];
  return [0, 2, 4].map((index) => Number.parseInt(raw.slice(index, index + 2), 16));
}

function toHex(value) {
  return Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
}

export function interpolateColor(low, high, fraction) {
  const from = parseHex(low);
  const to = parseHex(high);
  if (!from || !to) return low;
  const t = Math.max(0, Math.min(1, fraction));
  return `#${from.map((value, index) => toHex(value + (to[index] - value) * t)).join('')}`;
}

export function isSafeSvgColor(value) {
  if (typeof value !== 'string') return false;
  return /^#[0-9a-f]{3,8}$/i.test(value)
    || /^(?:rgb|rgba|hsl|hsla)\([0-9.,%\s+-]+\)$/i.test(value)
    || /^[a-z]{1,24}$/i.test(value);
}

export function resolveDepthRange(statistics, options = {}) {
  const settings = { ...DEFAULT_COLOR_OPTIONS, ...options };
  if (settings.depthColorMode === 'manual') {
    return { min: Number(settings.depthMin) || 0, max: Number(settings.depthMax) || 1 };
  }
  const min = statistics?.depth?.q1 ?? 0;
  const max = statistics?.depth?.q3 ?? 1;
  return max > min ? { min, max } : { min: statistics?.depth?.min ?? 0, max: (statistics?.depth?.max ?? min) || min + 1 };
}

export function resolveNodeColor(segment, orientation, statistics, options = {}) {
  const settings = { ...DEFAULT_COLOR_OPTIONS, ...options };
  const custom = segment.orientationStyle?.[orientation]?.color;
  if (isSafeSvgColor(custom)) return custom;
  if (settings.nodeColorMode === 'categorical') {
    const hash = [...String(segment.id)].reduce((value, character) => ((value * 31) + character.codePointAt(0)) >>> 0, 2166136261);
    return settings.categoricalPalette[hash % settings.categoricalPalette.length];
  }
  if (Number.isFinite(Number(segment.depth))) {
    const range = resolveDepthRange(statistics, settings);
    const fraction = range.max === range.min ? 0.5 : (segment.depth - range.min) / (range.max - range.min);
    return interpolateColor(settings.lowDepthColor, settings.highDepthColor, fraction);
  }
  return orientation === '+' ? settings.positiveNodeColor : settings.negativeNodeColor;
}
