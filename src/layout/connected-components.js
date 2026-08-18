export function findConnectedComponents(graph) {
  const neighbours = new Map(graph.segments.map((segment) => [segment.id, new Set()]));
  for (const pair of graph.edgePairs) {
    const { fromSegment, toSegment } = pair.forwardEdge;
    neighbours.get(fromSegment)?.add(toSegment);
    neighbours.get(toSegment)?.add(fromSegment);
  }

  const visited = new Set();
  const components = [];
  for (const segment of graph.segments) {
    if (visited.has(segment.id)) continue;
    const ids = [];
    const stack = [segment.id];
    visited.add(segment.id);
    while (stack.length > 0) {
      const id = stack.pop();
      ids.push(id);
      for (const neighbour of neighbours.get(id) ?? []) {
        if (!visited.has(neighbour)) {
          visited.add(neighbour);
          stack.push(neighbour);
        }
      }
    }
    components.push({ id: `component-${components.length + 1}`, segmentIds: ids });
  }
  return components.sort((a, b) => b.segmentIds.length - a.segmentIds.length);
}

export function packComponents(componentLayouts, options = {}) {
  const gap = options.componentGap ?? 80;
  const sortedLayouts = [...componentLayouts].sort((a, b) => (b.width * b.height) - (a.width * a.height));
  const targetRowWidth = options.targetRowWidth
    ?? Math.max(700, Math.sqrt(sortedLayouts.reduce((sum, item) => sum + item.width * item.height, 0)) * 1.65);
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;
  const packed = [];

  for (const component of sortedLayouts) {
    if (cursorX > 0 && cursorX + component.width > targetRowWidth) {
      cursorX = 0;
      cursorY += rowHeight + gap;
      rowHeight = 0;
    }
    packed.push({ ...component, offsetX: cursorX - component.minX, offsetY: cursorY - component.minY });
    cursorX += component.width + gap;
    rowHeight = Math.max(rowHeight, component.height);
  }
  return packed;
}
