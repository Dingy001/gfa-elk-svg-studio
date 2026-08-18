function quantile(sortedValues, fraction) {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  const index = (sortedValues.length - 1) * fraction;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

function calculateN50(lengths) {
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const target = total / 2;
  let cumulative = 0;
  for (const length of [...lengths].sort((a, b) => b - a)) {
    cumulative += length;
    if (cumulative >= target) return length;
  }
  return 0;
}

export function calculateGraphStats(graph) {
  const lengths = graph.segments.map((segment) => Number(segment.length) || 0);
  const depths = graph.segments
    .map((segment) => Number(segment.depth))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const totalLength = lengths.reduce((sum, length) => sum + length, 0);
  const weightedDepthSum = graph.segments.reduce(
    (sum, segment) => sum + (Number(segment.depth) || 0) * (Number(segment.length) || 0),
    0
  );
  const degreeBySegment = new Map(graph.segments.map((segment) => [segment.id, new Set()]));
  for (const edgePair of graph.edgePairs) {
    const edge = edgePair.forwardEdge;
    degreeBySegment.get(edge.fromSegment)?.add(edge.toSegment);
    degreeBySegment.get(edge.toSegment)?.add(edge.fromSegment);
  }

  const componentIds = new Map();
  let componentCount = 0;
  let largestComponentSize = 0;
  for (const segment of graph.segments) {
    if (componentIds.has(segment.id)) continue;
    const componentId = componentCount;
    componentCount += 1;
    let size = 0;
    const stack = [segment.id];
    componentIds.set(segment.id, componentId);
    while (stack.length > 0) {
      const current = stack.pop();
      size += 1;
      for (const neighbour of degreeBySegment.get(current) ?? []) {
        if (!componentIds.has(neighbour)) {
          componentIds.set(neighbour, componentId);
          stack.push(neighbour);
        }
      }
    }
    largestComponentSize = Math.max(largestComponentSize, size);
  }

  return {
    segmentCount: graph.segments.length,
    orientedNodeCount: graph.orientedNodes.length,
    linkCount: graph.links.length,
    physicalEdgeCount: graph.edgePairs.length,
    directedEdgeCount: graph.edges.length,
    totalLength,
    shortestSegment: lengths.length ? Math.min(...lengths) : 0,
    longestSegment: lengths.length ? Math.max(...lengths) : 0,
    n50: calculateN50(lengths),
    meanDepth: totalLength > 0
      ? weightedDepthSum / totalLength
      : (depths.reduce((sum, depth) => sum + depth, 0) / (depths.length || 1)),
    depth: {
      min: depths[0] ?? 0,
      q1: quantile(depths, 0.25),
      median: quantile(depths, 0.5),
      q3: quantile(depths, 0.75),
      max: depths.at(-1) ?? 0
    },
    componentCount,
    largestComponentSize,
    maxSegmentDegree: Math.max(0, ...[...degreeBySegment.values()].map((set) => set.size))
  };
}
