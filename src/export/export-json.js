export function exportGraphJSON(graph, layout = null, options = {}) {
  const payload = {
    metadata: {
      ...graph.metadata,
      exportedAt: new Date().toISOString(),
      generator: 'gfa-elk-svg-studio',
      version: '0.1.0',
      ...(options.metadata ?? {})
    },
    segments: graph.segments,
    orientedNodes: graph.orientedNodes,
    links: graph.links,
    edges: graph.edges,
    edgePairs: graph.edgePairs,
    statistics: layout?.statistics ?? options.statistics ?? null,
    layout
  };
  return options.stringify === false ? payload : JSON.stringify(payload, null, options.pretty === false ? 0 : 2);
}
