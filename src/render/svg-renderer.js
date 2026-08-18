import { resolveNodeColor } from './colors.js';
import { buildNodeLabel } from './labels.js';
import { dataAttributes, escapeXml, formatNumber } from './svg-utils.js';

const DEFAULT_OPTIONS = Object.freeze({
  edgeWidth: 1.8,
  edgeColor: '#3f4548',
  outlineColor: '#17313a',
  outlineWidth: 0.85,
  labelColor: '#0f172a',
  labelOutlineColor: 'none',
  labelFontSize: 8,
  backgroundColor: '#ffffff',
  debugGeometry: false,
  showEdgeArrows: false,
  displayMode: 'double',
  singleNodeColorMode: 'categorical'
});

function nodeTooltip(segment, node, graphNode) {
  return [
    `${node.id}${node.orientation === 'single' ? '' : ''}`,
    `Length: ${segment.length} bp`,
    `Depth: ${Number(segment.depth).toFixed(4)}${segment.depthSource ? ` (${segment.depthSource})` : ''}`,
    `Degree: ${graphNode.degree}`
  ].join('\n');
}

function distance(first, second) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function interpolate(first, second, fraction) {
  return {
    x: first.x + (second.x - first.x) * fraction,
    y: first.y + (second.y - first.y) * fraction
  };
}

function labelPointOnPolyline(points) {
  const cleanPoints = (points ?? []).filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
  if (cleanPoints.length === 0) return { point: { x: 0, y: 0 }, angle: 0 };
  if (cleanPoints.length === 1) return { point: cleanPoints[0], angle: 0 };
  const lengths = cleanPoints.slice(1).map((point, index) => distance(cleanPoints[index], point));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  if (total < 1e-9) return { point: cleanPoints[0], angle: 0 };
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      const start = cleanPoints[index];
      const end = cleanPoints[index + 1];
      const fraction = lengths[index] < 1e-9 ? 0 : remaining / lengths[index];
      let angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;
      return { point: interpolate(start, end, Math.max(0, Math.min(1, fraction))), angle };
    }
    remaining -= lengths[index];
  }
  return { point: cleanPoints.at(-1), angle: 0 };
}

function debugGeometryMarkup(layout, nodes, edges) {
  const pairs = Object.values(layout.segmentPairs).map((pair) => {
    const tangentEnd = {
      x: pair.center.x + pair.tangent.x * 28,
      y: pair.center.y + pair.tangent.y * 28
    };
    const normalEnd = {
      x: pair.center.x + pair.normal.x * 28,
      y: pair.center.y + pair.normal.y * 28
    };
    return `<g class="debug-pair" data-segment-id="${escapeXml(pair.segmentId)}">
      <line class="debug-backbone" x1="${formatNumber(pair.backboneStart.x)}" y1="${formatNumber(pair.backboneStart.y)}" x2="${formatNumber(pair.backboneEnd.x)}" y2="${formatNumber(pair.backboneEnd.y)}"/>
      <circle class="debug-center" cx="${formatNumber(pair.center.x)}" cy="${formatNumber(pair.center.y)}" r="2.5"/>
      <line class="debug-tangent" x1="${formatNumber(pair.center.x)}" y1="${formatNumber(pair.center.y)}" x2="${formatNumber(tangentEnd.x)}" y2="${formatNumber(tangentEnd.y)}"/>
      <line class="debug-normal" x1="${formatNumber(pair.center.x)}" y1="${formatNumber(pair.center.y)}" x2="${formatNumber(normalEnd.x)}" y2="${formatNumber(normalEnd.y)}"/>
    </g>`;
  }).join('\n');
  const ports = Object.values(nodes).flatMap((node) => {
    const portSets = node.orientation === 'single' ? Object.values(node.ports) : [node.ports];
    return portSets.map((nodePorts) => `
    <circle class="debug-port tail" cx="${formatNumber(nodePorts.tail.position.x)}" cy="${formatNumber(nodePorts.tail.position.y)}" r="2"/>
    <circle class="debug-port head" cx="${formatNumber(nodePorts.head.position.x)}" cy="${formatNumber(nodePorts.head.position.y)}" r="2"/>`);
  }).join('');
  const controls = edges.map((edge) => `<g class="debug-edge-controls">
    <line x1="${formatNumber(edge.p0.x)}" y1="${formatNumber(edge.p0.y)}" x2="${formatNumber(edge.p1.x)}" y2="${formatNumber(edge.p1.y)}"/>
    <line x1="${formatNumber(edge.p3.x)}" y1="${formatNumber(edge.p3.y)}" x2="${formatNumber(edge.p2.x)}" y2="${formatNumber(edge.p2.y)}"/>
    <circle cx="${formatNumber(edge.p1.x)}" cy="${formatNumber(edge.p1.y)}" r="1.8"/><circle cx="${formatNumber(edge.p2.x)}" cy="${formatNumber(edge.p2.y)}" r="1.8"/>
  </g>`).join('\n');
  return `<g id="debug-geometry">${pairs}${ports}${controls}</g>`;
}

export function renderSVG(graph, layout, options = {}) {
  if (!graph?.segments || !layout?.orientedNodes || !Array.isArray(layout.edges) || !layout.bounds) {
    throw new TypeError('renderSVG expects graph geometry produced by layoutGraph/buildGraphGeometry');
  }
  const settings = { ...DEFAULT_OPTIONS, ...options };
  const displayMode = settings.displayMode === 'single' ? 'single' : 'double';
  const isSingle = displayMode === 'single';
  if (isSingle && (!layout.singleNodes || !Array.isArray(layout.singleEdges))) {
    throw new TypeError('Single rendering expects singleNodes and singleEdges geometry');
  }
  const bounds = isSingle ? (layout.boundsSingle ?? layout.bounds) : (layout.boundsDouble ?? layout.bounds);
  const renderedNodes = isSingle ? layout.singleNodes : layout.orientedNodes;
  const renderedEdges = isSingle ? layout.singleEdges : layout.edges;
  const segmentById = new Map(graph.segments.map((segment) => [segment.id, segment]));
  const edgeGeometryById = new Map(renderedEdges.map((edge) => [edge.id, edge]));
  const graphEdges = isSingle
    ? graph.edgePairs.map((pair) => ({
      ...pair.forwardEdge,
      id: `single:${pair.id}`,
      pairId: pair.id,
      from: pair.forwardEdge.fromSegment,
      to: pair.forwardEdge.toSegment,
      orientedFrom: pair.forwardEdge.from,
      orientedTo: pair.forwardEdge.to,
      cigar: pair.cigar
    }))
    : graph.edges;
  const edgeMarkup = graphEdges.map((edge) => {
    const geometry = edgeGeometryById.get(edge.id);
    if (!geometry) throw new Error(`Missing geometry for edge ${edge.id}`);
    const typeClasses = geometry.type === 'reverse-pair' ? ' reverse-pair reverse-complement' : (geometry.type === 'self-loop' ? ' self-loop' : '');
    const marker = settings.showEdgeArrows ? ' marker-end="url(#edge-arrow)"' : '';
    const orientedFrom = edge.orientedFrom ?? edge.from;
    const orientedTo = edge.orientedTo ?? edge.to;
    const attributes = dataAttributes({ edgeId: edge.id, pairId: edge.pairId, from: edge.from, to: edge.to, orientedFrom, orientedTo, edgeType: geometry.type });
    return `<g class="gfa-edge-group"><path class="gfa-edge${typeClasses}" ${attributes} d="${geometry.path}"${marker}><title>${escapeXml(`${orientedFrom} → ${orientedTo}\nOverlap: ${edge.cigar}`)}</title></path><path class="gfa-edge-hit" ${attributes} d="${geometry.path}"/></g>`;
  }).join('\n');

  const nodeMarkup = [];
  const labelMarkup = [];
  const graphNodes = isSingle
    ? graph.segments.map((segment) => ({
      id: segment.id,
      segmentId: segment.id,
      orientation: 'single',
      degree: new Set(graphEdges.filter((edge) => edge.from === segment.id || edge.to === segment.id).map((edge) => edge.id)).size
    }))
    : graph.orientedNodes;
  for (const graphNode of graphNodes) {
    const geometry = renderedNodes[graphNode.id];
    const segment = segmentById.get(graphNode.segmentId);
    const colorOrientation = isSingle ? '+' : graphNode.orientation;
    const color = resolveNodeColor(segment, colorOrientation, layout.statistics, isSingle
      ? { ...settings, nodeColorMode: settings.singleNodeColorMode }
      : settings);
    const label = buildNodeLabel(segment, graphNode.orientation, { ...settings, displayMode });
    if (geometry.renderAsStroke) {
      const outlineWidth = geometry.width + settings.outlineWidth * 2;
      nodeMarkup.push(`<g class="gfa-node single-node" ${dataAttributes({ nodeId: graphNode.id, segmentId: graphNode.segmentId, orientation: graphNode.orientation })} style="--node-color:${escapeXml(color)};--node-width:${formatNumber(geometry.width)}px;--node-outline-width:${formatNumber(outlineWidth)}px" tabindex="0" role="button"><path class="single-node-outline" d="${geometry.svgPath}"/><path class="node-shape single-node-shape" d="${geometry.svgPath}"/><title>${escapeXml(nodeTooltip(segment, geometry, graphNode))}</title></g>`);
    } else {
      nodeMarkup.push(`<g class="gfa-node" ${dataAttributes({ nodeId: graphNode.id, segmentId: graphNode.segmentId, orientation: graphNode.orientation })} tabindex="0" role="button"><path class="node-shape" d="${geometry.svgPath}" fill="${escapeXml(color)}"/><title>${escapeXml(nodeTooltip(segment, geometry, graphNode))}</title></g>`);
    }
    const labelAnchor = labelPointOnPolyline(geometry.points ?? [geometry.centerlineStart, geometry.centerlineEnd]);
    if (label.full) {
      const labelX = formatNumber(labelAnchor.point.x);
      const labelY = formatNumber(labelAnchor.point.y);
      labelMarkup.push(`<text class="node-label" ${dataAttributes({ nodeId: graphNode.id })} x="${labelX}" y="${labelY}" transform="rotate(${formatNumber(labelAnchor.angle)} ${labelX} ${labelY})" text-anchor="middle" dominant-baseline="middle"><title>${escapeXml(label.full)}</title>${escapeXml(label.visible)}</text>`);
    }
  }

  const debugStyle = settings.debugGeometry ? `
    #debug-geometry{pointer-events:none}.debug-backbone{stroke:#7c3aed;stroke-width:1;stroke-dasharray:3 2}.debug-center{fill:#111827}.debug-tangent{stroke:#2563eb;stroke-width:1}.debug-normal{stroke:#dc2626;stroke-width:1}.debug-port.tail{fill:#eab308}.debug-port.head{fill:#16a34a}.debug-edge-controls line{stroke:#f97316;stroke-width:.7;stroke-dasharray:2 2}.debug-edge-controls circle{fill:#f97316}
  ` : '';
  const style = `
    .graph-background{fill:${settings.backgroundColor}}
    .gfa-edge-hit{fill:none;stroke:transparent;stroke-width:14;pointer-events:stroke;cursor:grab}
    .gfa-edge{fill:none;stroke:${settings.edgeColor};stroke-width:${settings.edgeWidth};stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;transition:opacity .15s,stroke .15s;pointer-events:stroke;cursor:grab}
    .gfa-edge:hover,.gfa-edge.is-connected,.gfa-edge.is-selected{stroke:#f59e0b;stroke-width:${settings.edgeWidth + 1}}
    .node-shape{stroke:${settings.outlineColor};stroke-width:${settings.outlineWidth};stroke-linejoin:round;vector-effect:non-scaling-stroke;transition:opacity .15s,filter .15s}
    .single-node-outline,.single-node-shape{fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
    .single-node-outline{stroke:${settings.outlineColor};stroke-width:var(--node-outline-width)}
    .single-node-shape{stroke:var(--node-color);stroke-width:var(--node-width)}
    .gfa-node{cursor:grab;outline:none}.gfa-node:not(.single-node):hover .node-shape,.gfa-node:not(.single-node).is-selected .node-shape{filter:drop-shadow(0 0 4px #f59e0b);stroke:#b45309;stroke-width:${settings.outlineWidth + 1.3}}
    .gfa-node.single-node:hover,.gfa-node.single-node.is-selected{filter:drop-shadow(0 0 4px #f59e0b)}.gfa-node.single-node:hover .single-node-outline,.gfa-node.single-node.is-selected .single-node-outline{stroke:#b45309;stroke-width:calc(var(--node-outline-width) + 2px)}
    .node-label{font:400 ${settings.labelFontSize}px ui-sans-serif,system-ui,sans-serif;fill:${settings.labelColor};stroke:none;pointer-events:none}
    #graph.has-selection .gfa-node:not(.is-selected):not(.is-neighbour),#graph.has-selection .gfa-edge:not(.is-connected),#graph.has-selection .node-label:not(.is-selected):not(.is-neighbour){opacity:.18}
    ${debugStyle}
  `.trim();
  const debugMarkup = settings.debugGeometry ? debugGeometryMarkup(layout, renderedNodes, renderedEdges) : '';
  const markerDefinition = settings.showEdgeArrows
    ? '<defs><marker id="edge-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M 0 0 L 6 3 L 0 6 Z" fill="currentColor"/></marker></defs>'
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" class="gfa-graph-svg" data-display-mode="${displayMode}" viewBox="${formatNumber(bounds.x)} ${formatNumber(bounds.y)} ${formatNumber(bounds.width)} ${formatNumber(bounds.height)}" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" role="img" aria-label="GFA assembly graph">
  <style>${style}</style>
  ${markerDefinition}
  <rect class="graph-background" x="${formatNumber(bounds.x)}" y="${formatNumber(bounds.y)}" width="${formatNumber(bounds.width)}" height="${formatNumber(bounds.height)}"/>
  <g id="graph">
    <g id="edges">${edgeMarkup}</g>
    <g id="nodes">${nodeMarkup.join('\n')}</g>
    <g id="labels">${labelMarkup.join('\n')}</g>
    ${debugMarkup}
  </g>
</svg>`;
}
