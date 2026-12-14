// Tests für die Mehrsprachigkeit (Übersetzungskatalog + Auflösung der Sprache).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadI18n(documentStub) {
  const sandbox = { globalThis: null };
  if (documentStub) sandbox.document = documentStub;
  sandbox.globalThis = sandbox;
  const code = readFileSync(join(root, 'extension/shared/i18n.js'), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: 'i18n.js' });
  return sandbox.YTLTI18n;
}

function jsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...jsFiles(full));
    else if (full.endsWith('.js')) out.push(full);
  }
  return out;
}

test('Alle Sprachen haben denselben Schlüsselsatz wie Deutsch', () => {
  const i18n = loadI18n();
  const reference = Object.keys(i18n.MESSAGES.de).sort();

  for (const code of i18n.LOCALES) {
    const keys = Object.keys(i18n.MESSAGES[code] || {}).sort();
    const missing = reference.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !reference.includes(key));
    assert.deepEqual(missing, [], `${code}: fehlende Schlüssel`);
    assert.deepEqual(extra, [], `${code}: unbekannte Schlüssel`);
  }
});

test('Keine leeren Übersetzungen', () => {
  const i18n = loadI18n();
  for (const code of i18n.LOCALES) {
    for (const [key, value] of Object.entries(i18n.MESSAGES[code])) {
      assert.ok(String(value).trim().length > 0, `${code}/${key} ist leer`);
    }
  }
});

test('Platzhalter stimmen mit dem deutschen Original überein', () => {
  const i18n = loadI18n();
  const placeholders = (text) => (String(text).match(/\{\d+\}/g) || []).sort();

  for (const code of i18n.LOCALES) {
    for (const [key, value] of Object.entries(i18n.MESSAGES[code])) {
      assert.deepEqual(
        placeholders(value),
        placeholders(i18n.MESSAGES.de[key]),
        `${code}/${key}: andere Platzhalter`
      );
    }
  }
});

test('Sprach-Tags werden auf vorhandene Kataloge abgebildet', () => {
  const i18n = loadI18n();

  assert.equal(i18n.resolve('de-AT'), 'de');
  assert.equal(i18n.resolve('DE'), 'de');
  assert.equal(i18n.resolve('pt-PT'), 'pt-BR');
  assert.equal(i18n.resolve('zh-Hans'), 'zh-CN');
  assert.equal(i18n.resolve('ja-JP'), 'ja');
  assert.equal(i18n.resolve('tlh'), 'en', 'unbekannte Sprache fällt auf Englisch zurück');
});

test('t() setzt Platzhalter ein und wechselt die Sprache', () => {
  const i18n = loadI18n();

  i18n.setLocale('de');
  assert.equal(i18n.t('badge.sent', ['Englisch']), 'gesendet → Englisch');

  i18n.setLocale('ja');
  assert.equal(i18n.t('pill.on'), 'オン');
  assert.equal(i18n.getLocale(), 'ja');

  i18n.setLocale('de');
  assert.equal(i18n.t('gibt.es.nicht'), 'gibt.es.nicht', 'unbekannter Schlüssel bleibt sichtbar');
});

test('Sprachliste enthält Automatisch plus alle Kataloge', () => {
  const i18n = loadI18n();
  i18n.setLocale('de');
  const list = i18n.locales();

  assert.equal(list[0].code, 'auto');
  assert.equal(list.length, i18n.LOCALES.length + 1);
  for (const code of i18n.LOCALES) {
    assert.ok(
      list.some((entry) => entry.code === code && entry.label.trim().length > 0),
      `${code} fehlt in der Liste`
    );
  }
});

test('Jeder im UI verwendete Schlüssel existiert im Katalog', () => {
  const i18n = loadI18n();
  const keys = new Set(Object.keys(i18n.MESSAGES.de));

  const used = new Set();
  for (const page of ['extension/ui/popup.html', 'extension/ui/options.html']) {
    const html = readFileSync(join(root, page), 'utf8');
    for (const match of html.matchAll(/data-i18n(?:-html|-title|-placeholder)?="([^"]+)"/g)) {
      used.add(match[1]);
    }
  }
  for (const file of jsFiles(join(root, 'extension'))) {
    const code = readFileSync(file, 'utf8');
    for (const match of code.matchAll(/\bt\('([a-zA-Z][\w.]*)'/g)) used.add(match[1]);
  }

  const missing = [...used].filter((key) => !keys.has(key)).sort();
  assert.deepEqual(missing, [], 'unbekannte Schlüssel in HTML/JS');
});

test('apply() setzt Text, HTML, title und placeholder', () => {
  const make = (attrs) => {
    const el = {
      attributes: { ...attrs },
      textContent: '',
      _children: [],
      get firstChild() {
        return this._children[0] || null;
      },
      get innerHTML() {
        return this._children
          .map((child) =>
            typeof child === 'string'
              ? child
              : child.tagName === 'code'
                ? '<code>' + child.textContent + '</code>'
                : child.textContent
          )
          .join('');
      },
      appendChild(node) {
        this._children.push(node);
        return node;
      },
      removeChild(node) {
        const index = this._children.indexOf(node);
        if (index >= 0) this._children.splice(index, 1);
        return node;
      },
      getAttribute: (name) => (name in el.attributes ? el.attributes[name] : null),
      setAttribute: (name, value) => {
        el.attributes[name] = value;
      }
    };
    return el;
  };

  const text = make({ 'data-i18n': 'button.save' });
  const html = make({ 'data-i18n-html': 'hint.baseUrl' });
  const title = make({ 'data-i18n-title': 'pill.chatTitleOn' });
  const placeholder = make({ 'data-i18n-placeholder': 'placeholder.apiKey' });
  const nodes = [text, html, title, placeholder];

  const documentStub = {
    documentElement: { lang: '', dir: '' },
    querySelectorAll: () => nodes,
    createElement: (tag) => ({ tagName: tag.toLowerCase(), textContent: '' }),
    createTextNode: (value) => value
  };

  const i18n = loadI18n(documentStub);
  i18n.setLocale('de');
  i18n.apply();

  assert.equal(text.textContent, 'Speichern');
  assert.match(html.innerHTML, /<code>/, 'HTML-Hinweise behalten ihre Auszeichnung');
  assert.match(html.innerHTML, /127\.0\.0\.1:11434/, 'Hinweistext bleibt erhalten');
  assert.equal(title.attributes.title, 'Chat-Übersetzung ausschalten');
  assert.equal(placeholder.attributes.placeholder, 'nur bei OpenAI-kompatiblen Servern mit Auth');
  assert.equal(documentStub.documentElement.lang, 'de');
  assert.equal(documentStub.documentElement.dir, 'ltr');
});

test('apply() ohne DOM-Unterstützung setzt den Hinweis als reinen Text', () => {
  const el = {
    attributes: { 'data-i18n-html': 'hint.baseUrl' },
    textContent: '',
    getAttribute: (name) => (name in el.attributes ? el.attributes[name] : null),
    setAttribute: () => {},
    appendChild: () => {}
  };
  const documentStub = {
    documentElement: { lang: '', dir: '' },
    querySelectorAll: () => [el]
  };

  const i18n = loadI18n(documentStub);
  i18n.setLocale('de');
  i18n.apply();

  assert.match(el.textContent, /127\.0\.0\.1:11434/);
  assert.doesNotMatch(el.textContent, /<code>/);
});
