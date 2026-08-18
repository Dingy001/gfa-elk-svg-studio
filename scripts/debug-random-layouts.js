import { readFile } from 'node:fs/promises';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { compareExpandedLayouts, expandedSegmentCentroids } from '../src/layout/expanded-randomization.js';
import { layoutGraph } from '../src/layout/index.js';

const inputPath = process.argv[2] ?? 'D:\\A-document\\mtDNA\\PMAT_mt_main.gfa';
const seeds = process.argv.slice(3).length > 0
  ? process.argv.slice(3).map(Number)
  : Array.from({ length: 10 }, (_, index) => 1001 + index);
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

function cubicPoint(start, firstControl, secondControl, end, fraction) {
  const inverse = 1 - fraction;
  return {
    x: inverse ** 3 * start.x + 3 * inverse ** 2 * fraction * firstControl.x + 3 * inverse * fraction ** 2 * secondControl.x + fraction ** 3 * end.x,
    y: inverse ** 3 * start.y + 3 * inverse ** 2 * fraction * firstControl.y + 3 * inverse * fraction ** 2 * secondControl.y + fraction ** 3 * end.y
  };
}

function svgPathArcLength(path, subdivisions = 80) {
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
    const firstControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const secondControl = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    const end = { x: Number(tokens[index++]), y: Number(tokens[index++]) };
    let previous = current;
    for (let step = 1; step <= subdivisions; step += 1) {
      const point = cubicPoint(current, firstControl, secondControl, end, step / subdivisions);
      total += distance(previous, point);
      previous = point;
    }
    current = end;
  }
  return total;
}

function segmentOrientation(layout, segmentId) {
  const points = layout.singleNodes[segmentId].points;
  const start = points[0];
  const end = points.at(-1);
  return Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI;
}

const graph = buildBidirectedGraph(parseGFA(await readFile(inputPath, 'utf8')));
const layouts = [];
for (const layoutSeed of seeds) layouts.push(await layoutGraph(graph, { layoutSeed }));
const baseline = layouts[0];

console.log(`input=${inputPath}`);
console.table(layouts.map((layout) => {
  const diagnostics = layout.expandedLayout.solver.diagnostics;
  const centroids = expandedSegmentCentroids(layout.expandedLayout);
  const bbox = diagnostics.componentBoundingBoxAfter[0];
  return {
    seed: layout.layoutSeed,
    initialChecksum: layout.expandedLayout.initialCoordinateChecksum,
    finalChecksum: layout.expandedLayout.finalCoordinateChecksum,
    segmentArcMeanError: diagnostics.segmentArcError.mean,
    segmentArcMaxError: diagnostics.segmentArcError.max,
    assemblyMeanError: diagnostics.assemblySpringError.mean,
    assemblyMaxError: diagnostics.assemblySpringError.max,
    minimumNonNeighbourDistance: diagnostics.minimumNonNeighbourDistanceAfter,
    bbox: `${bbox.width.toFixed(2)}x${bbox.height.toFixed(2)}`,
    centroid285: `${centroids['285'].x.toFixed(2)},${centroids['285'].y.toFixed(2)}`,
    centroid922: `${centroids['922'].x.toFixed(2)},${centroids['922'].y.toFixed(2)}`,
    orientation285: segmentOrientation(layout, '285'),
    orientation922: segmentOrientation(layout, '922'),
    differenceVsFirst: compareExpandedLayouts(baseline.expandedLayout, layout.expandedLayout).score
  };
}));

console.log('Draw 1 / Draw 2 / Draw 3');
console.table(layouts.slice(0, 3).map((layout, index) => {
  const centroids = expandedSegmentCentroids(layout.expandedLayout);
  const diagnostics = layout.expandedLayout.solver.diagnostics;
  return {
    draw: index + 1,
    seed: layout.layoutSeed,
    centroid285: `${centroids['285'].x.toFixed(3)},${centroids['285'].y.toFixed(3)}`,
    centroid922: `${centroids['922'].x.toFixed(3)},${centroids['922'].y.toFixed(3)}`,
    orientation285: segmentOrientation(layout, '285'),
    orientation922: segmentOrientation(layout, '922'),
    svgArc285: svgPathArcLength(layout.singleNodes['285'].svgPath),
    svgArc922: svgPathArcLength(layout.singleNodes['922'].svgPath),
    assemblyMaxError: diagnostics.assemblySpringError.max,
    layoutChecksum: layout.expandedLayout.finalCoordinateChecksum
  };
}));

console.log('Pairwise rigid-transform-invariant differences');
console.table([
  { layouts: 'Draw1 vs Draw2', score: compareExpandedLayouts(layouts[0].expandedLayout, layouts[1].expandedLayout).score },
  { layouts: 'Draw1 vs Draw3', score: compareExpandedLayouts(layouts[0].expandedLayout, layouts[2].expandedLayout).score },
  { layouts: 'Draw2 vs Draw3', score: compareExpandedLayouts(layouts[1].expandedLayout, layouts[2].expandedLayout).score }
]);
