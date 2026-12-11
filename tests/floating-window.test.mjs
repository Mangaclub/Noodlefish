// Tests für die Geometrie des schwebenden Untertitel-Fensters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadWindow() {
  const sandbox = { globalThis: null };
  sandbox.globalThis = sandbox;
  const code = readFileSync(join(root, 'extension/shared/floating-window.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'floating-window.js' });
  return sandbox.YTLTFloatingWindow;
}

const VIEWPORT = { width: 1280, height: 720 };

test('Ohne gespeicherte Werte entsteht ein Fenster im sichtbaren Bereich', () => {
  const geo = loadWindow();
  const rect = geo.normalizeRect(null, VIEWPORT);

  assert.ok(rect.w >= geo.MIN_WIDTH);
  assert.ok(rect.h >= geo.MIN_HEIGHT);
  assert.ok(rect.x >= 0 && rect.x + rect.w <= VIEWPORT.width, 'horizontal im Bild');
  assert.ok(rect.y >= 0 && rect.y + rect.h <= VIEWPORT.height, 'vertikal im Bild');
});

test('Unsinnige gespeicherte Werte werden korrigiert', () => {
  const geo = loadWindow();
  const rect = geo.normalizeRect({ x: 'abc', y: null, w: -50, h: 1 }, VIEWPORT);

  assert.equal(rect.w, geo.MIN_WIDTH, 'Breite fällt auf das Minimum');
  assert.equal(rect.h, geo.MIN_HEIGHT, 'Höhe fällt auf das Minimum');
  assert.ok(Number.isFinite(rect.x) && Number.isFinite(rect.y));
});

test('Ein weit außerhalb gespeichertes Fenster bleibt greifbar', () => {
  const geo = loadWindow();
  const rect = geo.normalizeRect({ x: -5000, y: -5000, w: 400, h: 200 }, VIEWPORT);

  assert.equal(rect.x, -400 + geo.KEEP_VISIBLE, 'links bleibt ein Streifen sichtbar');
  assert.equal(rect.y, 0, 'oben wird auf 0 gezogen');
});

test('Ziehen verschiebt um das Zeiger-Delta und behält die Größe', () => {
  const geo = loadWindow();
  const start = { x: 100, y: 100, w: 400, h: 200 };
  const moved = geo.computeDrag(start, { x: 200, y: 150 }, { x: 260, y: 190 }, VIEWPORT);

  assert.deepEqual({ ...moved }, { x: 160, y: 140, w: 400, h: 200 });
});

test('Ziehen über den Rand hinaus wird begrenzt', () => {
  const geo = loadWindow();
  const start = { x: 100, y: 100, w: 400, h: 200 };
  const moved = geo.computeDrag(start, { x: 0, y: 0 }, { x: 5000, y: 5000 }, VIEWPORT);

  assert.equal(moved.x, VIEWPORT.width - geo.KEEP_VISIBLE);
  assert.equal(moved.y, VIEWPORT.height - geo.KEEP_VISIBLE);
  assert.equal(moved.w, 400);
});

test('Skalieren vergrößert und verkleinert, mit Minimum', () => {
  const geo = loadWindow();
  const start = { x: 100, y: 100, w: 400, h: 200 };

  const bigger = geo.computeResize(start, { x: 500, y: 300 }, { x: 620, y: 380 }, VIEWPORT);
  assert.deepEqual({ ...bigger }, { x: 100, y: 100, w: 520, h: 280 });

  const smaller = geo.computeResize(start, { x: 500, y: 300 }, { x: 10, y: 10 }, VIEWPORT);
  assert.equal(smaller.w, geo.MIN_WIDTH);
  assert.equal(smaller.h, geo.MIN_HEIGHT);
  assert.equal(smaller.x, 100, 'Position bleibt beim Skalieren stehen');
});

test('Skalieren über den Viewport hinaus wird begrenzt', () => {
  const geo = loadWindow();
  const start = { x: 40, y: 40, w: 400, h: 200 };
  const huge = geo.computeResize(start, { x: 0, y: 0 }, { x: 9999, y: 9999 }, VIEWPORT);

  assert.equal(huge.w, VIEWPORT.width - 16, 'volle Breite minus Rand');
  assert.equal(huge.h, VIEWPORT.height - 16, 'volle Höhe minus Rand');
});

test('Kleiner Viewport: Fenster passt sich an', () => {
  const geo = loadWindow();
  const small = { width: 320, height: 240 };
  const rect = geo.normalizeRect({ x: 500, y: 500, w: 900, h: 900 }, small);

  assert.equal(rect.w, small.width - 16);
  assert.equal(rect.h, small.height - 16);
  assert.ok(rect.x <= small.width - geo.KEEP_VISIBLE);
  assert.ok(rect.y <= small.height - geo.KEEP_VISIBLE);
});
