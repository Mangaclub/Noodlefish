// Tests für den Untertitel-Verlauf (reine Datenstruktur, kein DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadHistory(limit) {
  const sandbox = { globalThis: null };
  sandbox.globalThis = sandbox;
  const code = readFileSync(join(root, 'extension/shared/subtitle-history.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'subtitle-history.js' });
  return new sandbox.YTLTSubtitleHistory(limit);
}

test('Teiltexte füllen eine Zeile, das Endergebnis schließt sie ab', () => {
  const history = loadHistory(5);

  const first = history.upsert('He wasn', true);
  assert.equal(history.upsert('He wasn\u2019t even', true), first, 'gleiche Zeile');
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].source, 'He wasn\u2019t even');
  assert.equal(history.rows[0].final, false);

  const closed = history.upsert('He wasn\u2019t even that big.', false);
  assert.equal(closed, first, 'Final schließt dieselbe Zeile ab');
  assert.equal(history.rows[0].final, true);
  assert.equal(history.open(), null);

  const next = history.upsert('When he started', true);
  assert.notEqual(next, first, 'neue Zeile nach dem Final');
  assert.equal(history.rows.length, 2);
  assert.equal(history.rows[1].final, false);
});

test('Final ohne offene Zeile legt eine abgeschlossene Zeile an', () => {
  const history = loadHistory(5);
  history.upsert('Erster Satz.', false);
  history.upsert('Zweiter Satz.', false);
  assert.equal(history.rows.length, 2);
  assert.ok(history.rows.every((row) => row.final));
});

test('Verlauf ist auf das Limit begrenzt', () => {
  const history = loadHistory(3);
  for (let index = 1; index <= 6; index += 1) {
    history.upsert('Satz ' + index, false);
  }
  assert.equal(history.rows.length, 3);
  assert.deepEqual(Array.from(history.rows, (row) => row.source), ['Satz 4', 'Satz 5', 'Satz 6']);
});

test('setLimit kürzt sofort und normalisiert unsinnige Werte', () => {
  const history = loadHistory(5);
  for (let index = 1; index <= 4; index += 1) history.upsert('Satz ' + index, false);
  history.setLimit(2);
  assert.deepEqual(Array.from(history.rows, (row) => row.source), ['Satz 3', 'Satz 4']);

  history.setLimit(0);
  assert.equal(history.limit, 5, 'ungültige Grenze fällt auf den Standard zurück');
  history.setLimit(999);
  assert.equal(history.limit, 24, 'Obergrenze greift');
});

test('Übersetzungen hängen an der Zeilen-ID und werden nicht doppelt geholt', () => {
  const history = loadHistory(5);
  const first = history.upsert('Erster Satz', true);

  assert.equal(history.needsTranslation(first, 'Erster Satz'), true);
  assert.equal(history.setTranslation(first, 'First sentence', 'Erster Satz'), true);
  assert.equal(history.needsTranslation(first, 'Erster Satz'), false);
  assert.equal(history.needsTranslation(first, 'Erster Satz.'), true, 'geänderter Text braucht neue Übersetzung');

  const closed = history.upsert('Erster Satz.', false);
  assert.equal(closed, first, 'Final schließt die laufende Zeile ab');
  history.setTranslation(first, 'Erste Fassung.', 'Erster Satz.');

  const second = history.upsert('Zweiter Satz', false);
  assert.notEqual(second, first);
  history.setTranslation(second, 'Second sentence', 'Zweiter Satz');

  assert.equal(history.find(first).translated, 'Erste Fassung.');
  assert.equal(history.find(second).translated, 'Second sentence');
  assert.equal(history.setTranslation(9999, 'x', 'y'), false, 'unbekannte ID wird ignoriert');
});

test('reset leert den Verlauf', () => {
  const history = loadHistory(5);
  history.upsert('Satz', false);
  history.reset();
  assert.equal(history.rows.length, 0);
  assert.equal(history.open(), null);
});
