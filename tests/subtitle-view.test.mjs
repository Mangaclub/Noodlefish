// Tests für das Rendern der Untertitel-Zeilen (Fake-DOM, kein Browser nötig).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function fakeElement(tag) {
  return {
    tagName: tag,
    className: '',
    textContent: '',
    children: [],
    style: {
      // wie CSSStyleDeclaration: setProperty schreibt die Eigenschaft
      setProperty(name, value) {
        this[name] = String(value);
      }
    },
    classes: [],
    classList: {
      add(name) {
        if (!this.owner.classes.includes(name)) this.owner.classes.push(name);
      }
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    }
  };
}

function createDocument() {
  return {
    createElement(tag) {
      const element = fakeElement(tag);
      element.classList.owner = element;
      return element;
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: String(text) };
    }
  };
}

function loadView() {
  const sandbox = { globalThis: null };
  sandbox.globalThis = sandbox;
  const code = readFileSync(join(root, 'extension/shared/subtitle-view.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'subtitle-view.js' });
  return sandbox.YTLTSubtitleView;
}

function listElement() {
  const doc = createDocument();
  const list = doc.createElement('div');
  list.classList.owner = list;
  // textContent = '' muss wie im DOM die Kinder entfernen
  Object.defineProperty(list, 'textContent', {
    get() {
      return '';
    },
    set(value) {
      if (value === '') list.children.length = 0;
    }
  });
  return { doc, list };
}

test('Neueste Zeile steht unten, ältere werden blasser', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(doc, list, [
    { source: 'eins', translated: 'one', final: true },
    { source: 'zwei', translated: 'two', final: true },
    { source: 'drei', translated: '', final: false }
  ], { showOriginal: true });

  assert.equal(list.children.length, 3);
  const [oldest, middle, newest] = list.children;

  assert.equal(newest.children[0].textContent, 'drei', 'ohne Übersetzung steht das Original groß');
  assert.deepEqual(newest.classes, ['ytlt-sub-partial']);
  assert.equal(middle.children[0].textContent, 'two');
  assert.equal(middle.children[1].textContent, 'zwei', 'Original klein darunter');
  assert.equal(middle.className, 'ytlt-sub-row');

  assert.equal(oldest.style.opacity, '0.72', '2 Zeilen Abstand → 1 - 2*0.14');
  assert.equal(middle.style.opacity, '0.86', '1 Zeile Abstand → 1 - 1*0.14');
  assert.equal(newest.style.opacity, undefined, 'neueste Zeile bleibt voll deckend');
});

test('Ohne Originaltext entfällt die zweite Zeile', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(doc, list, [{ source: 'こんにちは', translated: 'Hallo', final: true }], {
    showOriginal: false
  });

  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children.length, 1);
  assert.equal(list.children[0].children[0].textContent, 'Hallo');
});

test('Neuzeichnen ersetzt die alten Zeilen', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(doc, list, [
    { source: 'a', translated: 'A', final: true },
    { source: 'b', translated: 'B', final: true }
  ], { showOriginal: true });
  assert.equal(list.children.length, 2);

  view.renderRows(doc, list, [{ source: 'c', translated: 'C', final: false }], {
    showOriginal: true
  });
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].textContent, 'C');
});

test('Sprecher bekommt Farbe, Balken und Kürzel', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(
    doc,
    list,
    [{ source: 'こんにちは', translated: 'Hallo', final: true, speaker: 2 }],
    { showOriginal: false, speakerColors: ['#111111', '#22ff22'] }
  );

  const row = list.children[0];
  assert.deepEqual(row.classes, ['ytlt-sub-has-speaker']);
  assert.equal(row.style['--ytlt-speaker'], '#22ff22', 'Farbe von Sprecher 2 am Zeilenbalken');

  const main = row.children[0];
  const [badge, text] = main.children;
  assert.equal(badge.className, 'ytlt-sub-spk');
  assert.equal(badge.textContent, '2', 'Kürzel macht die Zuordnung auch ohne Farbwahrnehmung klar');
  assert.equal(badge.style.color, '#22ff22');
  assert.equal(text.textContent, 'Hallo');
});

test('Ohne Sprecher bleibt alles wie vorher', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(doc, list, [{ source: 'a', translated: 'A', final: true }], {
    showOriginal: false,
    speakerColors: ['#111111']
  });

  const row = list.children[0];
  assert.deepEqual(row.classes, []);
  assert.equal(row.children[0].textContent, 'A');
});

test('Sprecher ohne konfigurierte Farbe nutzt die Standardfarbe', () => {
  const view = loadView();
  const { doc, list } = listElement();

  view.renderRows(doc, list, [{ source: 'x', translated: 'X', final: true, speaker: 5 }], {
    showOriginal: false,
    speakerColors: ['#111111', '#222222']
  });

  const row = list.children[0];
  assert.deepEqual(row.classes, ['ytlt-sub-has-speaker']);
  assert.equal(row.style['--ytlt-speaker'], undefined, 'kein eigener Wert -> CSS-Fallback greift');
  assert.equal(row.children[0].children[0].textContent, '5');
});
