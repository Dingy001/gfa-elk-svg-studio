import { addPoints, buildDraggedEdgeGeometry } from './interaction-geometry.js';
import { COLOR_PALETTES, resolveVisualColor } from './visual-style.js';

const elements = {
  file: document.querySelector('#file-input'),
  displayMode: document.querySelector('#display-mode'),
  preset: document.querySelector('#layout-preset'),
  labelMenu: document.querySelector('#label-menu'),
  labelSummary: document.querySelector('#label-summary'),
  labelFields: [...document.querySelectorAll('input[name="label-field"]')],
  renderPathMode: document.querySelector('#render-path-mode'),
  draw: document.querySelector('#draw-button'),
  layoutSeed: document.querySelector('#layout-seed'),
  reuseSeed: document.querySelector('#reuse-seed-button'),
  fit: document.querySelector('#fit-button'),
  reset: document.querySelector('#reset-button'),
  resetEdits: document.querySelector('#reset-edits-button'),
  widthMinus: document.querySelector('#width-minus'),
  segmentWidth: document.querySelector('#segment-width'),
  widthPlus: document.querySelector('#width-plus'),
  segmentWidthValue: document.querySelector('#segment-width-value'),
  colorMode: document.querySelector('#color-mode'),
  palettePreset: document.querySelector('#palette-preset'),
  paletteInputs: [...document.querySelectorAll('[data-palette-index]')],
  colorControlGroups: [...document.querySelectorAll('[data-color-controls]')],
  uniformColor: document.querySelector('#uniform-color'),
  depthLowColor: document.querySelector('#depth-low-color'),
  depthHighColor: document.querySelector('#depth-high-color'),
  svg: document.querySelector('#svg-button'),
  png: document.querySelector('#png-button'),
  json: document.querySelector('#json-button'),
  pngScale: document.querySelector('#png-scale'),
  viewport: document.querySelector('#graph-viewport'),
  status: document.querySelector('#status'),
  statistics: document.querySelector('#statistics'),
  details: document.querySelector('#details-content')
};

const state = {
  filename: 'graph', sourceFile: null, graph: null, layout: null, statistics: null, svg: null, json: null,
  displayMode: 'single', lastLayoutSeed: null, originalViewBox: null, viewBox: null, panDrag: null, editorDrag: null,
  nodeOffsets: new Map(), edgeControlOffsets: new Map(),
  labelFields: new Set(),
  visualStyle: {
    segmentWidth: 20,
    colorMode: 'categorical',
    palettePreset: 'bandage',
    palette: [...COLOR_PALETTES.bandage],
    uniformColor: '#5c6fd0',
    depthLowColor: '#38bdf8',
    depthHighColor: '#f97316'
  }
};

const zero = () => ({ x: 0, y: 0 });
const LABEL_ORDER = ['id', 'length', 'depth', 'custom'];
const LABEL_NAMES = { id: 'ID', length: 'length', depth: 'depth', custom: 'Custom' };

function selectedLabelFields() {
  return LABEL_ORDER.filter((field) => state.labelFields.has(field));
}

function syncLabelControls() {
  elements.labelFields.forEach((input) => { input.checked = state.labelFields.has(input.value); });
  const selected = selectedLabelFields();
  if (elements.labelSummary) elements.labelSummary.textContent = selected.length
    ? selected.map((field) => LABEL_NAMES[field]).join(' + ')
    : 'No labels';
}

function createLayoutSeed() {
  const entropy = new Uint32Array(1);
  globalThis.crypto?.getRandomValues?.(entropy);
  return (Date.now() ^ Math.floor(performance.now() * 1000) ^ entropy[0]) >>> 0;
}

function createNewLayoutSeed() {
  let seed = createLayoutSeed();
  while (seed === state.lastLayoutSeed) seed = createLayoutSeed();
  return seed;
}

function normalizeSeedInput(value) {
  const seed = Number(value);
  return Number.isFinite(seed) ? seed >>> 0 : createLayoutSeed();
}

function segmentDepthRange() {
  const depths = (state.graph?.segments ?? []).map((segment) => Number(segment.depth)).filter(Number.isFinite);
  return depths.reduce((range, depth) => ({ min: Math.min(range.min, depth), max: Math.max(range.max, depth) }),
    depths.length ? { min: depths[0], max: depths[0] } : { min: 0, max: 1 });
}

function syncStyleControls() {
  const style = state.visualStyle;
  if (elements.segmentWidth) elements.segmentWidth.value = String(style.segmentWidth);
  if (elements.segmentWidthValue) elements.segmentWidthValue.value = `${style.segmentWidth} px`;
  if (elements.colorMode) elements.colorMode.value = style.colorMode;
  if (elements.palettePreset) elements.palettePreset.value = style.palettePreset;
  elements.paletteInputs.forEach((input, index) => { input.value = style.palette[index] ?? COLOR_PALETTES.bandage[index]; });
  if (elements.uniformColor) elements.uniformColor.value = style.uniformColor;
  if (elements.depthLowColor) elements.depthLowColor.value = style.depthLowColor;
  if (elements.depthHighColor) elements.depthHighColor.value = style.depthHighColor;
  elements.colorControlGroups.forEach((group) => { group.hidden = group.dataset.colorControls !== style.colorMode; });
}

function applyVisualStyle() {
  syncStyleControls();
  if (!state.graph) return;
  const style = state.visualStyle;
  const segments = new Map(state.graph.segments.map((segment) => [segment.id, segment]));
  const depthRange = segmentDepthRange();
  elements.viewport.querySelectorAll('.gfa-node').forEach((node) => {
    const segment = segments.get(node.dataset.segmentId);
    if (!segment) return;
    const color = resolveVisualColor(segment, style, depthRange);
    if (node.classList.contains('single-node')) {
      node.style.setProperty('--node-color', color);
      node.style.setProperty('--node-width', `${style.segmentWidth}px`);
      node.style.setProperty('--node-outline-width', `${style.segmentWidth + 1.7}px`);
    } else {
      node.querySelector('.node-shape')?.setAttribute('fill', color);
    }
  });
}

function setSegmentWidth(value) {
  const control = elements.segmentWidth;
  const minimum = Number(control?.min ?? 8);
  const maximum = Number(control?.max ?? 40);
  state.visualStyle.segmentWidth = Math.max(minimum, Math.min(maximum, Math.round(Number(value) || 20)));
  applyVisualStyle();
}

function setStatus(message, busy = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle('busy', busy);
}

function download(blob, extension) {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `${state.filename.replace(/\.(gfa1?|txt)$/i, '') || 'graph'}.${extension}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 500);
}

function escapeHtml(value) {
  const holder = document.createElement('div');
  holder.textContent = String(value ?? '');
  return holder.innerHTML;
}

function updateStats() {
  const stats = state.statistics;
  if (!stats) return;
  const modeLabel = state.displayMode === 'single' ? 'single strand' : 'double strand';
  elements.statistics.innerHTML = [
    `<strong>Mode:</strong> ${modeLabel}`,
    `<strong>Segments:</strong> ${stats.segmentCount}`,
    `<strong>Links:</strong> ${stats.linkCount}`,
    `<strong>Physical connections:</strong> ${stats.physicalEdgeCount}`,
    `<strong>Total length:</strong> ${stats.totalLength.toLocaleString()} bp`,
    `<strong>N50:</strong> ${stats.n50.toLocaleString()} bp`,
    `<strong>Depth:</strong> ${stats.meanDepth.toFixed(2)}×`,
    `<strong>Components:</strong> ${stats.componentCount}`
  ].join(' &nbsp;·&nbsp; ');
}

function renderedEdgeElements() {
  return [...elements.viewport.querySelectorAll('.gfa-edge')];
}

function renderNodeDetails(nodeId) {
  const orientedNode = state.graph.orientedNodes.find((candidate) => candidate.id === nodeId);
  const segmentId = orientedNode?.segmentId ?? nodeId;
  const segment = state.graph.segments.find((candidate) => candidate.id === segmentId);
  if (!segment) return;
  const connected = renderedEdgeElements().filter((edge) => edge.dataset.from === nodeId || edge.dataset.to === nodeId);
  const incoming = connected.filter((edge) => edge.dataset.to === nodeId).map((edge) => edge.dataset.orientedFrom).join(', ') || 'none';
  const outgoing = connected.filter((edge) => edge.dataset.from === nodeId).map((edge) => edge.dataset.orientedTo).join(', ') || 'none';
  const tagItems = segment.tagsRaw.map((tag) => `<li>${escapeHtml(tag.raw)}</li>`).join('') || '<li>none</li>';
  elements.details.classList.remove('muted');
  elements.details.innerHTML = `
    <dl class="detail-grid">
      <dt>Segment</dt><dd>${escapeHtml(segment.id)}</dd>
      <dt>View</dt><dd>${state.displayMode}</dd>
      <dt>Orientation</dt><dd>${orientedNode?.orientation ?? 'canonical'}</dd>
      <dt>Length</dt><dd>${segment.length.toLocaleString()} bp</dd>
      <dt>Depth</dt><dd>${Number(segment.depth).toFixed(4)}×</dd>
      <dt>Depth source</dt><dd>${segment.depthSource ?? 'default'}</dd>
      <dt>Sequence length</dt><dd>${segment.sequenceLength.toLocaleString()}</dd>
      <dt>Visible degree</dt><dd>${connected.length}</dd>
      <dt>Incoming</dt><dd>${escapeHtml(incoming)}</dd>
      <dt>Outgoing</dt><dd>${escapeHtml(outgoing)}</dd>
    </dl>
    <h3>Tags</h3><ul class="tag-list">${tagItems}</ul>
    <details class="sequence-block"><summary>Sequence ${segment.sequence ? `(${segment.sequence.length.toLocaleString()} bp)` : '(not provided)'}</summary><pre>${escapeHtml(segment.sequence ?? '*')}</pre></details>`;
}

function renderEdgeDetails(edgeElement) {
  const pair = state.graph.edgePairs.find((candidate) => candidate.id === edgeElement.dataset.pairId);
  const graphEdge = state.graph.edges.find((candidate) => candidate.id === edgeElement.dataset.edgeId) ?? pair?.forwardEdge;
  elements.details.classList.remove('muted');
  elements.details.innerHTML = `
    <dl class="detail-grid">
      <dt>Connection</dt><dd>${escapeHtml(edgeElement.dataset.pairId)}</dd>
      <dt>Visible edge</dt><dd>${escapeHtml(edgeElement.dataset.edgeId)}</dd>
      <dt>From</dt><dd>${escapeHtml(edgeElement.dataset.orientedFrom)}</dd>
      <dt>To</dt><dd>${escapeHtml(edgeElement.dataset.orientedTo)}</dd>
      <dt>Geometry</dt><dd>${escapeHtml(edgeElement.dataset.edgeType)}</dd>
      <dt>Overlap</dt><dd>${escapeHtml(graphEdge?.cigar ?? pair?.cigar ?? '*')}</dd>
      <dt>Overlap length</dt><dd>${Number(graphEdge?.overlapLength ?? pair?.overlapLength ?? 0).toLocaleString()} bp</dd>
    </dl>
    <p class="interaction-hint">Drag this edge to reshape its Bézier bend while keeping both endpoints attached.</p>`;
}

function clearSelection() {
  const root = elements.viewport.querySelector('#graph');
  if (!root) return;
  root.classList.remove('has-selection');
  root.querySelectorAll('.is-selected,.is-neighbour,.is-connected').forEach((item) => item.classList.remove('is-selected', 'is-neighbour', 'is-connected'));
}

function selectNode(nodeId) {
  clearSelection();
  const root = elements.viewport.querySelector('#graph');
  if (!root) return;
  root.classList.add('has-selection');
  root.querySelectorAll(`[data-node-id="${CSS.escape(nodeId)}"]`).forEach((item) => item.classList.add('is-selected'));
  for (const edge of renderedEdgeElements()) {
    if (edge.dataset.from !== nodeId && edge.dataset.to !== nodeId) continue;
    edge.classList.add('is-connected');
    const neighbour = edge.dataset.from === nodeId ? edge.dataset.to : edge.dataset.from;
    root.querySelectorAll(`[data-node-id="${CSS.escape(neighbour)}"]`).forEach((item) => item.classList.add('is-neighbour'));
  }
  renderNodeDetails(nodeId);
}

function selectEdge(edgeElement) {
  clearSelection();
  const root = elements.viewport.querySelector('#graph');
  if (!root) return;
  root.classList.add('has-selection');
  edgeElement.classList.add('is-selected', 'is-connected');
  for (const nodeId of [edgeElement.dataset.from, edgeElement.dataset.to]) {
    root.querySelectorAll(`[data-node-id="${CSS.escape(nodeId)}"]`).forEach((item) => item.classList.add('is-neighbour'));
  }
  renderEdgeDetails(edgeElement);
}

function activeEdgeGeometry() {
  const edges = state.displayMode === 'single' ? state.layout.singleEdges : state.layout.edges;
  return new Map(edges.map((edge) => [edge.id, edge]));
}

function applyNodeTransform(nodeId) {
  const offset = state.nodeOffsets.get(nodeId) ?? zero();
  const transform = `translate(${offset.x} ${offset.y})`;
  elements.viewport.querySelectorAll(`.gfa-node[data-node-id="${CSS.escape(nodeId)}"],.node-label[data-node-id="${CSS.escape(nodeId)}"]`)
    .forEach((element) => element.setAttribute('transform', transform));
}

function applyEdgePath(edgeElement, geometryById = activeEdgeGeometry()) {
  const base = geometryById.get(edgeElement.dataset.edgeId);
  if (!base) return;
  const sourceOffset = state.nodeOffsets.get(edgeElement.dataset.from) ?? zero();
  const targetOffset = state.nodeOffsets.get(edgeElement.dataset.to) ?? zero();
  const controlOffset = state.edgeControlOffsets.get(edgeElement.dataset.edgeId) ?? zero();
  const path = buildDraggedEdgeGeometry(base, sourceOffset, targetOffset, controlOffset).path;
  edgeElement.setAttribute('d', path);
  edgeElement.parentElement?.querySelector('.gfa-edge-hit')?.setAttribute('d', path);
}

function applyConnectedEdges(nodeId) {
  const geometryById = activeEdgeGeometry();
  renderedEdgeElements().filter((edge) => edge.dataset.from === nodeId || edge.dataset.to === nodeId)
    .forEach((edge) => applyEdgePath(edge, geometryById));
}

function resetEdits() {
  state.nodeOffsets.clear();
  state.edgeControlOffsets.clear();
  elements.viewport.querySelectorAll('.gfa-node,.node-label').forEach((element) => element.removeAttribute('transform'));
  const geometryById = activeEdgeGeometry();
  renderedEdgeElements().forEach((edge) => applyEdgePath(edge, geometryById));
  elements.resetEdits.disabled = true;
  setStatus('Manual geometry edits reset');
}

function screenToSvg(svg, clientX, clientY) {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}

function installSvgInteractions() {
  const svg = elements.viewport.querySelector('svg');
  const values = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  state.originalViewBox = { x: values[0], y: values[1], width: values[2], height: values[3] };
  state.viewBox = { ...state.originalViewBox };
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  svg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const node = event.target.closest('.gfa-node');
    const edgeTarget = event.target.closest('.gfa-edge,.gfa-edge-hit');
    const edge = edgeTarget?.closest('.gfa-edge-group')?.querySelector('.gfa-edge') ?? null;
    if (!node && !edge) return;
    event.preventDefault();
    event.stopPropagation();
    const target = node ?? edge;
    const kind = node ? 'node' : 'edge';
    const id = node ? node.dataset.nodeId : edge.dataset.edgeId;
    const start = screenToSvg(svg, event.clientX, event.clientY);
    const offsets = node ? state.nodeOffsets : state.edgeControlOffsets;
    state.editorDrag = { kind, id, target, start, origin: { ...(offsets.get(id) ?? zero()) }, moved: false };
    svg.setPointerCapture(event.pointerId);
    target.classList.add('is-dragging');
  });

  svg.addEventListener('pointermove', (event) => {
    if (!state.editorDrag) return;
    const current = screenToSvg(svg, event.clientX, event.clientY);
    const delta = { x: current.x - state.editorDrag.start.x, y: current.y - state.editorDrag.start.y };
    if (Math.hypot(delta.x, delta.y) > 0.5) state.editorDrag.moved = true;
    const next = addPoints(state.editorDrag.origin, delta);
    if (state.editorDrag.kind === 'node') {
      state.nodeOffsets.set(state.editorDrag.id, next);
      applyNodeTransform(state.editorDrag.id);
      applyConnectedEdges(state.editorDrag.id);
    } else {
      state.edgeControlOffsets.set(state.editorDrag.id, next);
      applyEdgePath(state.editorDrag.target);
    }
    elements.resetEdits.disabled = false;
  });

  const finishEditorDrag = (event) => {
    if (!state.editorDrag) return;
    const drag = state.editorDrag;
    drag.target.classList.remove('is-dragging');
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    state.editorDrag = null;
    if (drag.kind === 'node') selectNode(drag.id);
    else selectEdge(drag.target);
    if (drag.moved) setStatus(`${drag.kind === 'node' ? 'Node moved' : 'Edge curve reshaped'} · export preserves edits`);
  };
  svg.addEventListener('pointerup', finishEditorDrag);
  svg.addEventListener('pointercancel', finishEditorDrag);
  svg.addEventListener('click', (event) => {
    if (!event.target.closest('.gfa-node,.gfa-edge,.gfa-edge-hit')) clearSelection();
  });
  svg.querySelectorAll('.gfa-node').forEach((node) => node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectNode(node.dataset.nodeId); }
  }));
  applyVisualStyle();
  requestAnimationFrame(fitGraph);
}

function applyViewBox() {
  const svg = elements.viewport.querySelector('svg');
  if (!svg || !state.viewBox) return;
  const { x, y, width, height } = state.viewBox;
  svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
}

function fitGraph() {
  const graph = elements.viewport.querySelector('#graph');
  if (!graph) return;
  const box = graph.getBBox();
  const viewport = elements.viewport.getBoundingClientRect();
  if (viewport.width < 1 || viewport.height < 1 || box.width < 1 || box.height < 1) return;
  const paddingPixels = Math.min(40, Math.max(24, Math.min(viewport.width, viewport.height) * 0.045));
  const availableWidth = Math.max(1, viewport.width - paddingPixels * 2);
  const availableHeight = Math.max(1, viewport.height - paddingPixels * 2);
  const scale = Math.max(1e-9, Math.min(availableWidth / box.width, availableHeight / box.height));
  const width = viewport.width / scale;
  const height = viewport.height / scale;
  state.viewBox = {
    x: box.x + box.width / 2 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height
  };
  state.originalViewBox = { ...state.viewBox };
  applyViewBox();
}

function resetZoom() {
  fitGraph();
}

function resetInteractionState() {
  state.panDrag = null;
  state.editorDrag = null;
  state.nodeOffsets.clear();
  state.edgeControlOffsets.clear();
  elements.resetEdits.disabled = true;
}

async function loadFile(file, options = {}) {
  if (!file) return;
  state.sourceFile = file;
  state.filename = file.name || 'graph.gfa';
  state.displayMode = elements.displayMode?.value === 'double' ? 'double' : 'single';
  const layoutSeed = options.layoutSeed ?? createNewLayoutSeed();
  resetInteractionState();
  setStatus('Parsing GFA…', true);
  elements.viewport.innerHTML = '<div class="empty-state"><div class="empty-mark">···</div><h2>Building graph</h2><p>Parsing → bidirected model → ELK layout → SVG geometry</p></div>';
  const form = new FormData();
  form.append('gfa', file, state.filename);
  try {
    setStatus(`Building ${state.displayMode} geometry…`, true);
    const query = new URLSearchParams({
      preset: elements.preset.value,
      labelFields: selectedLabelFields().join(','),
      displayMode: state.displayMode,
      renderPathMode: ['polyline', 'smooth'].includes(elements.renderPathMode?.value)
        ? elements.renderPathMode.value
        : 'polyline',
      layoutSeed: String(layoutSeed),
      randomizeInitialGeometry: 'true'
    });
    const response = await fetch(`/api/layout?${query}`, { method: 'POST', body: form });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
    state.graph = result.graph;
    state.layout = result.layout;
    state.statistics = result.statistics;
    state.svg = result.svg;
    state.json = result.json;
    state.lastLayoutSeed = result.layoutSeed ?? result.layout?.layoutSeed ?? layoutSeed;
    if (elements.layoutSeed) elements.layoutSeed.value = String(state.lastLayoutSeed);
    elements.viewport.innerHTML = result.svg;
    installSvgInteractions();
    updateStats();
    [elements.svg, elements.png, elements.json, elements.draw, elements.reuseSeed].forEach((button) => { if (button) button.disabled = false; });
    const warnings = [...(result.graph.warnings ?? []), ...(result.layout.warnings ?? [])];
    setStatus(warnings.length ? `Rendered with ${warnings.length} warning(s) · seed ${state.lastLayoutSeed}` : `Rendered ${result.statistics.segmentCount} segments · seed ${state.lastLayoutSeed}`);
  } catch (error) {
    elements.viewport.innerHTML = `<div class="empty-state"><div class="empty-mark">!</div><h2>Could not render</h2><p>${escapeHtml(error.message)}</p></div>`;
    setStatus(error.message);
  }
}

function exportBounds() {
  const graph = elements.viewport.querySelector('#graph');
  if (!graph) return state.originalViewBox;
  const box = graph.getBBox();
  const padding = Math.max(20, Math.min(box.width, box.height) * 0.04);
  return { x: box.x - padding, y: box.y - padding, width: Math.max(1, box.width + padding * 2), height: Math.max(1, box.height + padding * 2) };
}

function currentSvgText() {
  const source = elements.viewport.querySelector('svg');
  if (!source) return state.svg;
  const clone = source.cloneNode(true);
  const bounds = exportBounds();
  clone.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
  clone.setAttribute('width', String(Math.ceil(bounds.width)));
  clone.setAttribute('height', String(Math.ceil(bounds.height)));
  const background = clone.querySelector('.graph-background');
  if (background) {
    background.setAttribute('x', String(bounds.x));
    background.setAttribute('y', String(bounds.y));
    background.setAttribute('width', String(bounds.width));
    background.setAttribute('height', String(bounds.height));
  }
  clone.querySelector('#graph')?.classList.remove('has-selection');
  clone.querySelectorAll('.is-selected,.is-neighbour,.is-connected,.is-dragging').forEach((item) => item.classList.remove('is-selected', 'is-neighbour', 'is-connected', 'is-dragging'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
}

function currentJsonText() {
  const payload = JSON.parse(state.json);
  payload.interactionEdits = {
    displayMode: state.displayMode,
    nodeOffsets: Object.fromEntries(state.nodeOffsets),
    edgeControlOffsets: Object.fromEntries(state.edgeControlOffsets),
    visualStyle: { ...state.visualStyle, palette: [...state.visualStyle.palette] }
  };
  return JSON.stringify(payload, null, 2);
}

async function svgToPng(svgText, scale) {
  const parser = new DOMParser();
  const svg = parser.parseFromString(svgText, 'image/svg+xml').documentElement;
  const viewBox = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  const blobUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = blobUrl; });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewBox[2] * scale);
    canvas.height = Math.ceil(viewBox[3] * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, viewBox[2], viewBox[3]);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('PNG export failed')), 'image/png'));
  } finally { URL.revokeObjectURL(blobUrl); }
}

elements.file?.addEventListener('change', () => loadFile(elements.file.files[0]));
elements.displayMode?.addEventListener('change', () => state.sourceFile && loadFile(state.sourceFile));
elements.preset?.addEventListener('change', () => state.sourceFile && loadFile(state.sourceFile));
elements.labelFields.forEach((input) => input.addEventListener('change', () => {
  if (input.checked) state.labelFields.add(input.value);
  else state.labelFields.delete(input.value);
  syncLabelControls();
  if (state.sourceFile) loadFile(state.sourceFile, { layoutSeed: state.lastLayoutSeed });
}));
elements.renderPathMode?.addEventListener('change', () => state.sourceFile && loadFile(state.sourceFile, { layoutSeed: state.lastLayoutSeed }));
elements.draw?.addEventListener('click', () => state.sourceFile && loadFile(state.sourceFile, { layoutSeed: createNewLayoutSeed() }));
elements.reuseSeed?.addEventListener('click', () => state.sourceFile && loadFile(state.sourceFile, { layoutSeed: normalizeSeedInput(elements.layoutSeed?.value) }));
elements.fit?.addEventListener('click', fitGraph);
elements.reset?.addEventListener('click', resetZoom);
elements.resetEdits?.addEventListener('click', resetEdits);
elements.segmentWidth?.addEventListener('input', () => setSegmentWidth(elements.segmentWidth.value));
elements.widthMinus?.addEventListener('click', () => setSegmentWidth(state.visualStyle.segmentWidth - 1));
elements.widthPlus?.addEventListener('click', () => setSegmentWidth(state.visualStyle.segmentWidth + 1));
elements.colorMode?.addEventListener('change', () => {
  state.visualStyle.colorMode = elements.colorMode.value;
  applyVisualStyle();
});
elements.palettePreset?.addEventListener('change', () => {
  const preset = elements.palettePreset.value;
  if (COLOR_PALETTES[preset]) {
    state.visualStyle.palettePreset = preset;
    state.visualStyle.palette = [...COLOR_PALETTES[preset]];
  }
  applyVisualStyle();
});
elements.paletteInputs.forEach((input, index) => input.addEventListener('input', () => {
  state.visualStyle.palette[index] = input.value;
  state.visualStyle.palettePreset = 'custom';
  applyVisualStyle();
}));
elements.uniformColor?.addEventListener('input', () => {
  state.visualStyle.uniformColor = elements.uniformColor.value;
  applyVisualStyle();
});
elements.depthLowColor?.addEventListener('input', () => {
  state.visualStyle.depthLowColor = elements.depthLowColor.value;
  applyVisualStyle();
});
elements.depthHighColor?.addEventListener('input', () => {
  state.visualStyle.depthHighColor = elements.depthHighColor.value;
  applyVisualStyle();
});
elements.svg?.addEventListener('click', () => download(new Blob([currentSvgText()], { type: 'image/svg+xml' }), 'svg'));
elements.json?.addEventListener('click', () => download(new Blob([currentJsonText()], { type: 'application/json' }), 'json'));
elements.png?.addEventListener('click', async () => {
  setStatus('Rasterizing current edited geometry…', true);
  try { download(await svgToPng(currentSvgText(), Number(elements.pngScale.value)), 'png'); setStatus('PNG ready'); }
  catch (error) { setStatus(error.message); }
});

elements.viewport.addEventListener('wheel', (event) => {
  if (!state.viewBox) return;
  event.preventDefault();
  const svg = elements.viewport.querySelector('svg');
  const cursor = screenToSvg(svg, event.clientX, event.clientY);
  const factor = event.deltaY > 0 ? 1.12 : 0.88;
  const nextWidth = Math.max(state.originalViewBox.width * .03, Math.min(state.originalViewBox.width * 20, state.viewBox.width * factor));
  const actual = nextWidth / state.viewBox.width;
  state.viewBox = {
    x: cursor.x - (cursor.x - state.viewBox.x) * actual,
    y: cursor.y - (cursor.y - state.viewBox.y) * actual,
    width: nextWidth,
    height: state.viewBox.height * actual
  };
  applyViewBox();
}, { passive: false });

elements.viewport.addEventListener('pointerdown', (event) => {
  if (!state.viewBox || event.button !== 0 || event.target.closest('.gfa-node,.gfa-edge,.gfa-edge-hit')) return;
  elements.viewport.setPointerCapture(event.pointerId);
  state.panDrag = { x: event.clientX, y: event.clientY, viewBox: { ...state.viewBox } };
  elements.viewport.classList.add('is-panning');
});
elements.viewport.addEventListener('pointermove', (event) => {
  if (!state.panDrag) return;
  const rect = elements.viewport.getBoundingClientRect();
  state.viewBox.x = state.panDrag.viewBox.x - (event.clientX - state.panDrag.x) * state.panDrag.viewBox.width / rect.width;
  state.viewBox.y = state.panDrag.viewBox.y - (event.clientY - state.panDrag.y) * state.panDrag.viewBox.height / rect.height;
  applyViewBox();
});
function finishPan() { state.panDrag = null; elements.viewport.classList.remove('is-panning'); }
elements.viewport.addEventListener('pointerup', finishPan);
elements.viewport.addEventListener('pointercancel', finishPan);

document.querySelectorAll('[data-fixture]').forEach((button) => button.addEventListener('click', async () => {
  document.querySelectorAll('[data-fixture]').forEach((item) => item.classList.remove('active'));
  button.classList.add('active');
  const response = await fetch(`/fixtures/${button.dataset.fixture}`);
  await loadFile(new File([await response.blob()], button.dataset.fixture, { type: 'text/plain' }));
}));

if (!document.querySelector('.fixture-switcher')) {
  fetch('/fixtures/linear.gfa').then(async (response) => loadFile(new File([await response.blob()], 'linear.gfa', { type: 'text/plain' })));
}

let resizeFrame = null;
const viewportObserver = new ResizeObserver(() => {
  if (!state.graph) return;
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(fitGraph);
});
viewportObserver.observe(elements.viewport);

syncLabelControls();
syncStyleControls();
