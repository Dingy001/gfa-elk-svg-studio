import { resolveGeometryOptions } from '../geometry/geometry-options.js';
import { calculateSegmentDrawnLengths, resolveNodeWidth, segmentBpLength } from '../geometry/node-scale.js';

export function buildSegmentPairs(graph, options = {}) {
  const settings = resolveGeometryOptions(options);
  const nodeById = new Map(graph.orientedNodes.map((node) => [node.id, node]));
  const statistics = options.statistics;
  const drawnLengths = calculateSegmentDrawnLengths(graph.segments, settings);
  return graph.segments.map((segment) => {
    const nodeWidth = resolveNodeWidth(segment, statistics, settings);
    const bpLength = segmentBpLength(segment);
    const drawnLength = drawnLengths.get(segment.id) ?? settings.minimumNodeLength;
    segment.bpLength = bpLength;
    segment.drawnLength = drawnLength;
    return {
      id: `segment:${segment.id}`,
      segmentId: segment.id,
      segment,
      positiveNode: nodeById.get(`${segment.id}+`),
      negativeNode: nodeById.get(`${segment.id}-`),
      bpLength,
      drawnLength,
      nodeWidth,
      elkWidth: drawnLength + settings.pairPadding * 2,
      elkHeight: nodeWidth * 2 + settings.strandGap + settings.pairPadding * 2
    };
  });
}
