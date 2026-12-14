// Tests für den Übersetzungsstil (natural / neutral / strict / cold):
//  - jeder Stil erzeugt eigene Prompt-Regeln
//  - der Stil landet im Prompt und im Cache-Schlüssel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function loadBackground(settings, fetchImpl) {
  const listeners = {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Promise,
    Map,
    Set,
    JSON,
    Math,
    Date,
    Number,
    String,
    Object,
    Array,
    Error,
    URL,
    AbortController,
    TextDecoder,
    TextEncoder,
    Uint8Array,
    ArrayBuffer,
    fetch: fetchImpl,
    YTLT_LANGUAGES: [],
    ytltLangNameEn: (code) => code,
    browser: {
      storage: {
        local: {
          get: async () => ({ settings }),
          set: async () => {}
        },
        onChanged: { addListener: (fn) => { listeners.storageChanged = fn; } }
      },
      runtime: {
        onConnect: { addListener: (fn) => { listeners.connect = fn; } },
        onMessage: { addListener: (fn) => { listeners.message = fn; } }
      },
      tabs: { sendMessage: () => {} }
    }
  };
  sandbox.globalThis = sandbox;

  const code = ['extension/shared/i18n.js', 'extension/shared/languages.js', 'extension/background.js']
    .map((name) => readFileSync(join(root, name), 'utf8'))
    .join('\n;\n');
  vm.runInNewContext(code, sandbox, { filename: 'background.js' });
  sandbox.YTLTI18n.setLocale('de');

  return { sandbox, listeners };
}

/** Zeichnet die System-Prompts der Modellaufrufe auf und antwortet nummeriert. */
function recorder() {
  const prompts = [];
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    const system = body.messages.find((m) => m.role === 'system').content;
    prompts.push(system);
    const count = (system.match(/Output exactly (\d+)/) || [, '1'])[1];
    const lines = [];
    for (let i = 1; i <= Number(count); i += 1) lines.push(i + ') ok');
    return {
      ok: true,
      status: 200,
      json: async () => ({ message: { content: lines.join('\n') } })
    };
  };
  return { prompts, fetchImpl };
}

const settingsWithStyle = (style) => ({
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  model: 'test-model',
  uiLanguage: 'de',
  translationStyle: style
});

test('buildPrompt: natural behält die Ton-Regeln, strict und cold übersetzen wörtlich', () => {
  const { buildPrompt } = loadBackground({}, async () => ({ ok: false, status: 500 })).sandbox;

  const natural = buildPrompt(['草'], 'ja', 'de', 'natural').system;
  const strict = buildPrompt(['草'], 'ja', 'de', 'strict').system;
  const cold = buildPrompt(['草'], 'ja', 'de', 'cold').system;
  const neutral = buildPrompt(['草'], 'ja', 'de', 'neutral').system;

  assert.match(natural, /Laughter stays laughter/);
  assert.match(natural, /Never make a casual line formal/);

  assert.match(strict, /Translate literally and completely/);
  assert.match(strict, /not as "lol"/);
  assert.match(cold, /cold, purely factual tone/);
  assert.match(cold, /plain literal meaning/);
  assert.match(neutral, /neutral, factual register/);

  for (const prompt of [natural, strict, cold, neutral]) {
    assert.match(prompt, /Rules:/);
    assert.match(prompt, /Output only the numbered lines\./);
  }
  assert.notEqual(natural, strict);
  assert.notEqual(strict, cold);
});

test('buildPrompt: unbekannter Stil fällt auf natural zurück', () => {
  const { buildPrompt } = loadBackground({}, async () => ({ ok: false, status: 500 })).sandbox;
  const fallback = buildPrompt(['草'], 'ja', 'de', 'irgendwas').system;
  const natural = buildPrompt(['草'], 'ja', 'de', 'natural').system;
  assert.equal(fallback, natural);
});

test('translateTexts: Stil geht in den Prompt und in den Cache-Schlüssel ein', async () => {
  const { prompts, fetchImpl } = recorder();
  const { sandbox: bg, listeners } = loadBackground(settingsWithStyle('natural'), fetchImpl);

  await bg.translateTexts(['草'], 'ja', 'de');
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Laughter stays laughter/);

  // Gleicher Text, anderer Stil: darf nicht aus dem Cache kommen.
  listeners.storageChanged({ settings: { newValue: settingsWithStyle('cold') } }, 'local');
  await bg.translateTexts(['草'], 'ja', 'de');
  assert.equal(prompts.length, 2, 'cold wurde nicht neu übersetzt');
  assert.match(prompts[1], /plain literal meaning/);

  // Gleicher Stil noch einmal: jetzt muss der Cache greifen.
  await bg.translateTexts(['草'], 'ja', 'de');
  assert.equal(prompts.length, 2, 'Cache für cold greift nicht');
});
