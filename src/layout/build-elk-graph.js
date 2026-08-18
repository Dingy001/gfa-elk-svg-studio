import { resolveElkPreset } from './elk-presets.js';
import { buildSegmentPairs } from './segment-pair.js';
import { normalizeLayoutSeed } from './random-seed.js';

export function buildElkGraph(graphModel, options = {}) {
  const componentIds = new Set(options.segmentIds ?? graphModel.segments.map((segment) => segment.id));
  const segmentPairs = (options.segmentPairs ?? buildSegmentPairs(graphModel, options))
    .filter((pair) => componentIds.has(pair.segmentId));
  const edges = [];
  for (const physicalConnection of graphModel.edgePairs) {
    const edge = physicalConnection.forwardEdge;
    if (edge.fromSegment === edge.toSegment) continue;
    if (!componentIds.has(edge.fromSegment) || !componentIds.has(edge.toSegment)) continue;
    edges.push({
      id: `physical:${physicalConnection.id}`,
      sources: [`segment:${edge.fromSegment}`],
      targets: [`segment:${edge.toSegment}`],
      physicalConnectionId: physicalConnection.id
    });
  }
  return {
    id: options.id ?? 'root',
    layoutOptions: resolveElkPreset(options.preset, {
      ...(options.elkOptions ?? {}),
      'elk.randomSeed': String(normalizeLayoutSeed(options.randomSeed))
    }),
    children: segmentPairs.map((pair) => ({
      id: pair.id,
      segmentId: pair.segmentId,
      width: pair.elkWidth,
      height: pair.elkHeight
    })),
    edges
  };
}
