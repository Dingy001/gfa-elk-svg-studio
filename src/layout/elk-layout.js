import ELK from 'elkjs/lib/elk.bundled.js';
import { buildElkGraph } from './build-elk-graph.js';
import { buildSegmentPairs } from './segment-pair.js';

function fallbackCircle(component, pairById) {
  const count = component.segmentIds.length;
  const maximumLength = Math.max(40, ...component.segmentIds.map((id) => pairById.get(id).drawnLength));
  const radius = count === 1 ? 0 : Math.max(maximumLength, count * 34);
  const centers = {};
  component.segmentIds.forEach((id, index) => {
    const angle = count === 1 ? 0 : (Math.PI * 2 * index) / count;
    centers[id] = { x: radius + Math.cos(angle) * radius, y: radius + Math.sin(angle) * radius };
  });
  return {
    centers,
    minX: -maximumLength / 2,
    minY: -maximumLength / 2,
    width: radius * 2 + maximumLength,
    height: radius * 2 + maximumLength
  };
}

export async function layoutComponentWithELK(graph, component, options = {}) {
  const pairs = options.segmentPairs ?? buildSegmentPairs(graph, options);
  const pairById = new Map(pairs.map((pair) => [pair.segmentId, pair]));
  if (component.segmentIds.length === 1) return fallbackCircle(component, pairById);
  const input = buildElkGraph(graph, {
    ...options,
    id: component.id,
    segmentIds: component.segmentIds,
    segmentPairs: pairs
  });
  const elk = options.elkInstance ?? new ELK();
  try {
    const result = await elk.layout(input);
    const centers = {};
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of result.children ?? []) {
      const segmentId = node.id.startsWith('segment:') ? node.id.slice('segment:'.length) : node.id;
      centers[segmentId] = { x: node.x + node.width / 2, y: node.y + node.height / 2 };
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + node.width);
      maxY = Math.max(maxY, node.y + node.height);
    }
    if (Object.keys(centers).length !== component.segmentIds.length) throw new Error('ELK returned an incomplete component');
    return { centers, minX, minY, width: maxX - minX, height: maxY - minY, elkGraph: input };
  } catch (error) {
    if (options.fallback === false) throw error;
    return { ...fallbackCircle(component, pairById), elkGraph: input, warning: `ELK fallback used: ${error.message}` };
  }
}

export { ELK_PRESETS } from './elk-presets.js';
