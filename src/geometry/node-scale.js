import { resolveGeometryOptions } from './geometry-options.js';
import { clamp } from './vector.js';

export function segmentBpLength(segment) {
  return Math.max(0, Number(segment?.length) || 0);
}

export function calculateSegmentDrawnLengths(segments, options = {}) {
  const settings = resolveGeometryOptions(options);
  const physicalSegments = Array.isArray(segments) ? segments : [];
  const nodeCount = physicalSegments.length;
  const totalBp = physicalSegments.reduce((sum, segment) => sum + segmentBpLength(segment), 0);
  const targetDrawnGraphLength = Math.max(
    nodeCount * settings.meanNodeLength,
    settings.minTotalGraphLength
  );
  const autoNodeLengthPerMegabase = totalBp > 0
    ? targetDrawnGraphLength / (totalBp / 1_000_000)
    : 0;
  return new Map(physicalSegments.map((segment) => {
    const proportionalLength = autoNodeLengthPerMegabase * segmentBpLength(segment) / 1_000_000;
    return [segment.id, Math.max(settings.minimumNodeLength, proportionalLength)];
  }));
}

export function resolveNodeWidth(segment, statistics, options = {}) {
  const settings = resolveGeometryOptions(options);
  if (!settings.depthAffectsWidth) return settings.nodeWidth;
  const meanDepth = statistics?.meanDepth || 1;
  const depthRatio = Math.max(0.01, (Number(segment.depth) || 0) / meanDepth);
  return clamp(
    settings.nodeWidth * Math.pow(depthRatio, settings.depthWidthPower),
    settings.minNodeWidth,
    settings.maxNodeWidth
  );
}
