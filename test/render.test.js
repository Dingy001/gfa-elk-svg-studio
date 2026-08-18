import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { layoutGraph } from '../src/layout/index.js';
import { renderSVG } from '../src/render/svg-renderer.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function polylineMidpoint(points) {
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  let remaining = total / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index]) {
      const fraction = lengths[index] === 0 ? 0 : remaining / lengths[index];
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * fraction,
        y: points[index].y + (points[index + 1].y - points[index].y) * fraction
      };
    }
    remaining -= lengths[index];
  }
  return points.at(-1);
}

function cubicPoint(start, firstControl, secondControl, end, fraction) {
  const inverse = 1 - fraction;
  return {
    x: inverse ** 3 * start.x + 3 * inverse ** 2 * fraction * firstControl.x + 3 * inverse * fraction ** 2 * secondControl.x + fraction ** 3 * end.x,
    y: inverse ** 3 * start.y + 3 * inverse ** 2 * fraction * firstControl.y + 3 * inverse * fraction ** 2 * secondControl.y + fraction ** 3 * end.y
  };
}

function smoothSvgPathArcLength(path, subdivisions = 40) {
  const tokens = path.match(/[MC]|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? [];
  let index = 0;
  let current = null;
  let total = 0;
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === 'M') {
      current = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
      continue;
    }
    assert.equal(command, 'C');
    const firstControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const secondControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    let previous = current;
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = cubicPoint(current, firstControl, secondControl, end, step / subdivisions);
      total += Math.hypot(point.x - previous.x, point.y - previous.y);
      previous = point;
    }
    current = end;
  }
  return total;
}

test('renders semantic, layered, self-contained SVG', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const svg = renderSVG(graph, await layoutGraph(graph));
  assert.match(svg, /<style>/);
  assert.match(svg, /id="edges"/);
  assert.match(svg, /id="nodes"/);
  assert.match(svg, /id="labels"/);
  assert.match(svg, /data-node-id="A\+"/);
  assert.match(svg, /data-from="A\+" data-to="B\+"/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test('self-loop and reverse-complement connection render non-zero finite cubic paths', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('self-loop.gfa')));
  const svg = renderSVG(graph, await layoutGraph(graph));
  assert.match(svg, /class="gfa-edge self-loop"/);
  assert.match(svg, /class="gfa-edge reverse-pair reverse-complement"/);
  assert.match(svg, / C /);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test('geometry debug helpers are opt-in only', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const layout = await layoutGraph(graph);
  const normalSvg = renderSVG(graph, layout);
  assert.doesNotMatch(normalSvg, /id="debug-geometry"/);
  assert.doesNotMatch(normalSvg, /debug-backbone/);
  const debugSvg = renderSVG(graph, layout, { debugGeometry: true });
  assert.match(debugSvg, /id="debug-geometry"/);
  assert.match(debugSvg, /debug-backbone/);
  assert.match(debugSvg, /debug-edge-controls/);
});

test('single SVG renders canonical segments and physical connections only', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const layout = await layoutGraph(graph);
  const svg = renderSVG(graph, layout, { displayMode: 'single' });
  assert.match(svg, /data-display-mode="single"/);
  assert.equal((svg.match(/class="gfa-node single-node"/g) ?? []).length, graph.segments.length);
  assert.equal((svg.match(/class="gfa-edge(?: |")/g) ?? []).length, graph.edgePairs.length);
  assert.match(svg, /class="node-shape single-node-shape"/);
  assert.match(svg, /data-node-id="A"/);
  assert.doesNotMatch(svg, /data-node-id="A-"/);
  assert.match(svg, /data-oriented-from="A\+" data-oriented-to="B\+"/);
  assert.match(svg, /class="gfa-edge"[^>]+d="M [^"]+ L [^"]+"/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test('none label mode omits visual text labels', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const svg = renderSVG(graph, await layoutGraph(graph), { displayMode: 'single', labelMode: 'none' });
  assert.doesNotMatch(svg, /class="node-label"/);
});

test('independent label fields render arbitrary combinations', async () => {
  const graph = buildBidirectedGraph(parseGFA('S\tA\tAAAA\tDP:f:3'));
  const svg = renderSVG(graph, await layoutGraph(graph), {
    displayMode: 'single',
    labelFields: ['id', 'length', 'depth']
  });
  assert.match(svg, />A · 4 bp · 3\.00×<\/text>/);
  const lengthOnly = renderSVG(graph, await layoutGraph(graph), {
    displayMode: 'single',
    labelFields: ['length']
  });
  assert.match(lengthOnly, />4 bp<\/text>/);
  assert.doesNotMatch(lengthOnly, />A ·/);
});

test('single node labels are placed on the segment centerline', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const layout = await layoutGraph(graph);
  const svg = renderSVG(graph, layout, { displayMode: 'single', labelMode: 'id' });
  const match = svg.match(/<text class="node-label" data-node-id="A" x="([^"]+)" y="([^"]+)" transform="rotate\(([^ ]+) [^)]+\)"/);
  assert.ok(match);
  const expected = polylineMidpoint(layout.singleNodes.A.points);
  assert.equal(Number(match[1]), Number(expected.x.toFixed(3)));
  assert.equal(Number(match[2]), Number(expected.y.toFixed(3)));
  assert.ok(Number.isFinite(Number(match[3])));
});

test('single SVG paths preserve expanded segment arc lengths and remain finite', async () => {
  const graph = buildBidirectedGraph(parseGFA([
    'S\tA\t*\tLN:i:10000',
    'S\tB\t*\tLN:i:5000',
    'S\tC\t*\tLN:i:1000',
    'L\tA\t+\tB\t+\t1M',
    'L\tB\t+\tC\t+\t1M',
    'L\tC\t+\tA\t+\t1M'
  ].join('\n')));
  const layout = await layoutGraph(graph, { randomSeed: 117, renderPathMode: 'smooth' });
  const svg = renderSVG(graph, layout, { displayMode: 'single' });
  assert.doesNotMatch(svg, /NaN|Infinity/);
  for (const segment of graph.segments) {
    const node = layout.singleNodes[segment.id];
    const ratio = smoothSvgPathArcLength(node.svgPath) / node.drawnLength;
    assert.ok(ratio >= 0.95 && ratio <= 1.05, `${segment.id} SVG arc ratio ${ratio}`);
  }
});

test('Bandage-like single SVG emits round-joined expanded point polylines', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('cycle.gfa')));
  const layout = await layoutGraph(graph, { layoutSeed: 3935595031, renderPathMode: 'polyline' });
  const svg = renderSVG(graph, layout, { displayMode: 'single' });
  assert.match(svg, /stroke-linejoin:round/);
  for (const node of Object.values(layout.singleNodes)) {
    assert.match(node.svgPath, /^M .* L /);
    assert.doesNotMatch(node.svgPath, / [CQ] /);
    assert.equal((node.svgPath.match(/ L /g) ?? []).length, node.points.length - 1);
  }
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test('double SVG remains the default and keeps both oriented strands', async () => {
  const graph = buildBidirectedGraph(parseGFA(await fixture('linear.gfa')));
  const svg = renderSVG(graph, await layoutGraph(graph));
  assert.match(svg, /data-display-mode="double"/);
  assert.equal((svg.match(/class="gfa-node"/g) ?? []).length, graph.orientedNodes.length);
  assert.equal((svg.match(/class="gfa-edge(?: |")/g) ?? []).length, graph.edges.length);
});
