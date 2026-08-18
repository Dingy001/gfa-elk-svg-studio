import express from 'express';
import multer from 'multer';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  buildBidirectedGraph,
  calculateGraphStats,
  exportGraphJSON,
  layoutGraph,
  parseGFA,
  renderSVG
} from '../index.js';
import { normalizeLayoutSeed } from '../layout/random-seed.js';

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(currentDirectory, '../..');
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const port = Number(process.env.PORT) || 4173;

app.use(express.json({ limit: '30mb' }));
app.use(express.text({ type: ['text/plain', 'application/gfa'], limit: '30mb' }));
app.use(express.static(resolve(projectRoot, 'public')));
app.use('/fixtures', express.static(resolve(projectRoot, 'test/fixtures')));

function inputText(request) {
  if (request.file) return request.file.buffer.toString('utf8');
  if (typeof request.body === 'string') return request.body;
  if (typeof request.body?.gfa === 'string') return request.body.gfa;
  throw Object.assign(new Error('Upload a GFA file or send a `gfa` string'), { status: 400 });
}

function makeGraph(request) {
  const parsed = parseGFA(inputText(request));
  const graph = buildBidirectedGraph(parsed);
  const statistics = calculateGraphStats(graph);
  return { graph, statistics };
}

app.post('/api/parse', upload.single('gfa'), (request, response, next) => {
  try {
    const { graph, statistics } = makeGraph(request);
    response.json({ ...graph, statistics });
  } catch (error) {
    next(error);
  }
});

app.post('/api/layout', upload.single('gfa'), async (request, response, next) => {
  try {
    const { graph, statistics } = makeGraph(request);
    const layoutSeed = normalizeLayoutSeed(request.query.layoutSeed ?? request.query.randomSeed);
    const randomizeInitialGeometry = request.query.randomizeInitialGeometry !== 'false';
    const options = {
      preset: request.query.preset ?? 'bandage',
      labelMode: request.query.labelMode ?? 'none',
      labelFields: request.query.labelFields ?? '',
      displayMode: request.query.displayMode === 'double' ? 'double' : 'single',
      renderPathMode: ['polyline', 'smooth'].includes(request.query.renderPathMode)
        ? request.query.renderPathMode
        : 'polyline',
      layoutSeed,
      randomizeInitialGeometry,
      statistics
    };
    const layout = await layoutGraph(graph, options);
    const svg = renderSVG(graph, layout, options);
    response.json({ graph, statistics, layout, svg, json: exportGraphJSON(graph, layout), layoutSeed, randomSeed: layoutSeed });
  } catch (error) {
    next(error);
  }
});

app.get('/api/health', (_request, response) => response.json({ ok: true, service: 'gfa-elk-svg-studio' }));

app.use((error, _request, response, _next) => {
  const status = error.status ?? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  response.status(status).json({ error: error.message ?? 'Unexpected server error' });
});

export function startServer(listenPort = port) {
  return app.listen(listenPort, () => {
    console.log(`GFA ELK SVG Studio: http://localhost:${listenPort}`);
  });
}

export { app };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer();
