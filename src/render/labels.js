export function truncateLabel(text, maxChars = 22) {
  const value = String(text ?? '');
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(1, maxChars - 3))}...`;
}

export function formatBaseLength(length) {
  const value = Number(length) || 0;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 1 : 2)} Mb`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 100_000 ? 1 : 2)} kb`;
  return `${value} bp`;
}

export function buildNodeLabel(segment, orientation, options = {}) {
  const single = options.displayMode === 'single' || orientation === 'single' || orientation == null;
  const custom = single
    ? (segment.orientationStyle?.['+']?.label ?? segment.orientationStyle?.['-']?.label)
    : segment.orientationStyle?.[orientation]?.label;
  const defaultLabel = single ? segment.id : `${segment.id}${orientation}`;
  const legacyFields = {
    none: [], id: ['id'], 'id-length': ['id', 'length'], 'id-depth': ['id', 'depth'], custom: ['custom']
  };
  const requested = Array.isArray(options.labelFields)
    ? options.labelFields
    : (typeof options.labelFields === 'string'
      ? options.labelFields.split(',')
      : (legacyFields[options.labelMode ?? 'id'] ?? ['id']));
  const fields = new Set(requested.map((field) => String(field).trim().toLowerCase()).filter(Boolean));
  const parts = [];
  if (fields.has('id')) parts.push(defaultLabel);
  if (fields.has('length')) parts.push(formatBaseLength(segment.length));
  if (fields.has('depth')) parts.push(`${Number(segment.depth).toFixed(2)}×`);
  if (fields.has('custom') && custom) parts.push(custom);
  const label = parts.join(' · ');
  return { full: String(label), visible: truncateLabel(label, options.maxLabelChars ?? 22) };
}
