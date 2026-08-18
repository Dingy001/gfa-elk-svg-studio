import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createSmoothSegmentPath } from '../src/geometry/node-path.js';
import { COLOR_PALETTES, interpolateHexColor, resolveVisualColor, stableColorIndex } from '../public/visual-style.js';

test('smooth segment path preserves endpoints and emits finite cubic Bézier commands', () => {
  const path = createSmoothSegmentPath([{ x: 0, y: 0 }, { x: 10, y: 12 }, { x: 28, y: 8 }, { x: 40, y: 20 }], 0.78);
  assert.match(path, /^M 0 0 C /);
  assert.match(path, /40 20$/);
  assert.equal((path.match(/ C /g) ?? []).length, 3);
  assert.doesNotMatch(path, /NaN|Infinity/);
});

test('visual colors support deterministic palettes, uniform color and depth gradient', () => {
  assert.equal(stableColorIndex('segment-A', 9), stableColorIndex('segment-A', 9));
  assert.equal(interpolateHexColor('#000000', '#ffffff', 0.5), '#808080');
  const categorical = { colorMode: 'categorical', palette: COLOR_PALETTES.vivid };
  assert.ok(COLOR_PALETTES.vivid.includes(resolveVisualColor({ id: 'A', depth: 4 }, categorical)));
  assert.equal(resolveVisualColor({ id: 'A' }, { colorMode: 'uniform', uniformColor: '#123456' }), '#123456');
  const depth = { colorMode: 'depth', depthLowColor: '#000000', depthHighColor: '#ffffff' };
  assert.equal(resolveVisualColor({ depth: 5 }, depth, { min: 0, max: 10 }), '#808080');
});

test('main toolbar exposes width, palette and freely editable color controls', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of ['segment-width', 'width-minus', 'width-plus', 'color-mode', 'palette-preset', 'uniform-color', 'depth-low-color', 'depth-high-color']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.equal((html.match(/data-palette-index=/g) ?? []).length, 9);
});

test('main toolbar exposes polyline and smooth path comparison modes', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="render-path-mode"/);
  assert.match(html, /value="polyline" selected/);
  assert.match(html, /value="smooth"/);
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /renderPathMode: \['polyline', 'smooth'\]\.includes/);
  assert.match(app, /layoutSeed: state\.lastLayoutSeed/);
});

test('label menu exposes independent checkbox fields and fit tracks the drawing viewport', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="label-menu"/);
  for (const field of ['id', 'length', 'depth', 'custom']) {
    assert.match(html, new RegExp(`name="label-field" value="${field}"`));
  }
  assert.doesNotMatch(html, /value="id-length"|value="id-depth"/);
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /new ResizeObserver/);
  assert.match(app, /elements\.viewport\.getBoundingClientRect\(\)/);
  assert.match(app, /requestAnimationFrame\(fitGraph\)/);
  assert.match(app, /labelFields: selectedLabelFields\(\)\.join\(','\)/);
});

test('Draw graph and Reuse seed use explicit randomized layoutSeed requests', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /layoutSeed: String\(layoutSeed\)/);
  assert.match(app, /randomizeInitialGeometry: 'true'/);
  assert.match(app, /elements\.draw.*layoutSeed: createNewLayoutSeed\(\)/);
  assert.match(app, /elements\.reuseSeed.*layoutSeed: normalizeSeedInput/);
});
