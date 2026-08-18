import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBidirectedGraph, layoutGraph, parseGFA } from '../src/index.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gfa = await readFile(resolve(projectRoot, 'test/fixtures/bubble.gfa'), 'utf8');
const graph = buildBidirectedGraph(parseGFA(gfa));
const layout = await layoutGraph(graph, { preset: 'bandage' });
const output = {
  metadata: { fixture: 'bubble.gfa', preset: layout.preset },
  bounds: layout.bounds,
  segmentPairs: Object.values(layout.segmentPairs).map((pair) => ({
    id: pair.id,
    segmentId: pair.segmentId,
    center: pair.center,
    angle: pair.angle,
    directionSign: pair.directionSign,
    tangent: pair.tangent,
    normal: pair.normal,
    backbone: pair.backbone,
    positive: {
      id: pair.positiveGeometry.id,
      centerlineStart: pair.positiveGeometry.centerlineStart,
      centerlineEnd: pair.positiveGeometry.centerlineEnd,
      tail: pair.positiveGeometry.tail,
      head: pair.positiveGeometry.head,
      ports: pair.positiveGeometry.ports
    },
    negative: {
      id: pair.negativeGeometry.id,
      centerlineStart: pair.negativeGeometry.centerlineStart,
      centerlineEnd: pair.negativeGeometry.centerlineEnd,
      tail: pair.negativeGeometry.tail,
      head: pair.negativeGeometry.head,
      ports: pair.negativeGeometry.ports
    }
  })),
  edges: layout.edges.map(({ id, source, target, type, p0, p1, p2, p3 }) => ({ id, source, target, type, p0, p1, p2, p3 }))
};
const outputDirectory = resolve(projectRoot, 'debug');
await mkdir(outputDirectory, { recursive: true });
await writeFile(resolve(outputDirectory, 'bubble.geometry.json'), JSON.stringify(output, null, 2), 'utf8');
console.log('wrote debug/bubble.geometry.json');
