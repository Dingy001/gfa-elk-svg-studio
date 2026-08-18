import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBidirectedGraph, layoutGraph, parseGFA, renderSVG } from '../src/index.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = resolve(projectRoot, 'test/output');
const fixtures = ['linear', 'orientation', 'bubble', 'cycle', 'self-loop'];

await mkdir(outputDirectory, { recursive: true });
for (const name of fixtures) {
  const gfa = await readFile(resolve(projectRoot, `test/fixtures/${name}.gfa`), 'utf8');
  const graph = buildBidirectedGraph(parseGFA(gfa));
  const preset = name === 'cycle' ? 'cycle' : 'bandage';
  const layout = await layoutGraph(graph, { preset });
  for (const displayMode of ['single', 'double']) {
    const svg = renderSVG(graph, layout, { displayMode });
    await writeFile(resolve(outputDirectory, `${name}.${displayMode}.svg`), svg, 'utf8');
    console.log(`wrote test/output/${name}.${displayMode}.svg`);
  }
}
