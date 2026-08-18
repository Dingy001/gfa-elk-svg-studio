import { readFile } from 'node:fs/promises';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { layoutGraph } from '../src/layout/index.js';

const inputPath = process.argv[2] ?? 'D:\\A-document\\mtDNA\\PMAT_mt_main.gfa';
const randomSeed = Number(process.argv[3] ?? 3935595031);
const focusIds = new Set(['285', '922', '4915', '5665', '7376', '8370', '8398', '8411', '9556', '10365']);
const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);
const segmentArc = (points) => points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);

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
    if (command !== 'C') throw new Error(`Unsupported segment path command: ${command}`);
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

const graph = buildBidirectedGraph(parseGFA(await readFile(inputPath, 'utf8')));
const layout = await layoutGraph(graph, { randomSeed });
const solved = layout.expandedLayout;

console.log(`input=${inputPath}`);
console.log(`seed=${randomSeed}`);
console.log('solver');
console.table({
  iterationsRun: solved.solver.iterationsRun,
  repulsionStrength: solved.solver.repulsionStrength,
  repulsionRadius: solved.solver.repulsionRadius,
  repulsionSoftening: solved.solver.repulsionSoftening,
  centeringStrength: solved.solver.centeringStrength,
  allFinite: solved.solver.diagnostics.allFinite,
  maxPointDisplacement: solved.solver.diagnostics.maxPointDisplacement
});

console.log('segments');
console.table(Object.values(solved.segments)
  .filter((segment) => focusIds.has(segment.segmentId))
  .map((segment) => {
    const expandedPoints = solved.points.filter((point) => point.segmentId === segment.segmentId).sort((first, second) => first.index - second.index);
    const node = layout.singleNodes[segment.segmentId];
    const expandedPolylineArc = segmentArc(expandedPoints);
    const renderedCenterlineArc = segmentArc(node.points);
    const svgPathArc = svgPathArcLength(node.svgPath);
    return {
      ID: segment.segmentId,
      drawnLength: segment.drawnLength,
      expandedPolylineArc,
      renderedCenterlineArc,
      svgPathArc,
      expandedDrawnRatio: expandedPolylineArc / segment.drawnLength,
      svgDrawnRatio: svgPathArc / segment.drawnLength
    };
  }));

console.log('assembly springs');
console.table(solved.springs.filter((spring) => spring.type === 'assembly').map((spring) => {
  const edge = layout.singleEdges.find((candidate) => candidate.pairId === spring.pairId);
  const expandedEndpointDistance = distance(solved.pointById[spring.from], solved.pointById[spring.to]);
  const renderedEndpointDistance = distance(edge.p0, edge.p3);
  return { pair: spring.pairId, source: spring.from, target: spring.to, expandedEndpointDistance, renderedEndpointDistance };
}));

const diagnostics = solved.solver.diagnostics;
console.log('spatial diagnostics');
console.table({
  segmentArcErrorMax: diagnostics.segmentArcError.max,
  segmentArcErrorMean: diagnostics.segmentArcError.mean,
  assemblySpringErrorMax: diagnostics.assemblySpringError.max,
  assemblySpringErrorMean: diagnostics.assemblySpringError.mean,
  minimumNonNeighbourDistanceBefore: diagnostics.minimumNonNeighbourDistanceBefore,
  minimumNonNeighbourDistanceAfter: diagnostics.minimumNonNeighbourDistanceAfter,
  numberOfVeryCloseNonNeighbourPairsBefore: diagnostics.numberOfVeryCloseNonNeighbourPairsBefore,
  numberOfVeryCloseNonNeighbourPairsAfter: diagnostics.numberOfVeryCloseNonNeighbourPairsAfter
});

console.log('closest non-neighbour pairs before');
console.table(diagnostics.closestNonNeighbourPairs);
console.log('component bounding boxes before');
console.table(diagnostics.componentBoundingBoxBefore);
console.log('component bounding boxes after');
console.table(diagnostics.componentBoundingBoxAfter);
