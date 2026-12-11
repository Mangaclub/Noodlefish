// Regressionstests für die STT-Brücke des Hintergrundskripts:
//  1. Antworten müssen über den offenen Port gehen (das Content-Script hört nur dort,
//     nicht auf runtime.onMessage).
//  2. Der Audio-Transport läuft über HTTP (POST /session + /audio + Long-Poll), weil
//     Firefox ws:// aus Erweiterungen heraus auf wss:// hochstuft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function respond(data, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => data
  };
}

function createServer() {
  const state = { events: [], audioBytes: 0, audioPosts: 0, deleted: false, urls: [] };

  async function fakeFetch(url, options = {}) {
    const target = new URL(url);
    const method = (options.method || 'GET').toUpperCase();
    state.urls.push(method + ' ' + target.pathname);

    if (method === 'POST' && target.pathname === '/session') {
      return respond({
        id: 'sess1',
        type: 'ready',
        backend: 'qwen3-asr',
        model: 'Qwen/Qwen3-ASR-1.7B',
        streaming: false,
        sampleRate: 16000
      });
    }
    if (method === 'POST' && target.pathname.endsWith('/audio')) {
      state.audioPosts += 1;
      state.audioBytes += options.body.byteLength;
      return respond({ ok: true });
    }
    if (method === 'POST' && target.pathname.endsWith('/config')) {
      return respond({ ok: true });
    }
    if (method === 'DELETE') {
      state.deleted = true;
      return respond({ ok: true });
    }
    if (method === 'GET' && target.pathname.endsWith('/events')) {
      const since = Number(target.searchParams.get('since') || 0);
      const deadline = Date.now() + 40;
      while (state.events.length <= since && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return respond({ events: state.events.slice(since), next: state.events.length });
    }
    return respond({ error: 'unerwartet: ' + method + ' ' + target.pathname }, 404);
  }

  return { state, fakeFetch };
}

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
      tabs: {
        // Muss nicht erreichbar sein: der Port ist der Rückkanal.
        sendMessage: () => {
          throw new TypeError('browser.tabs.sendMessage is not available');
        }
      }
    }
  };
  sandbox.globalThis = sandbox;

  const code = ['extension/shared/i18n.js', 'extension/shared/languages.js', 'extension/background.js']
    .map((name) => readFileSync(join(root, name), 'utf8'))
    .join('\n;\n');
  vm.runInNewContext(code, sandbox, { filename: 'background.js' });
  sandbox.YTLTI18n.setLocale('de');

  return listeners;
}

function createPort() {
  const received = [];
  const port = {
    name: 'ytlt:audio',
    sender: { tab: { id: 1 } },
    onMessage: { addListener: (fn) => { port.handle = fn; } },
    onDisconnect: { addListener: (fn) => { port.disconnected = fn; } },
    postMessage: (message) => received.push(message),
    disconnect: () => {}
  };
  return { port, received };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const settingsFor = (url) => ({ provider: 'nmt', sttUrl: url, uiLanguage: 'de' });

test('Status und Segmente kommen über den Port an', async () => {
  const { state, fakeFetch } = createServer();
  const listeners = loadBackground(settingsFor('ws://127.0.0.1:8765/stream'), fakeFetch);

  const { port, received } = createPort();
  listeners.connect(port);
  port.handle({ type: 'open', language: 'ja' });
  await sleep(60);

  assert.ok(
    state.urls.includes('POST /session'),
    'ws://-Adresse wird auf HTTP abgebildet: ' + state.urls.join(', ')
  );

  state.events.push({ type: 'ready', backend: 'qwen3-asr', model: 'Qwen/Qwen3-ASR-1.7B' });
  state.events.push({ type: 'partial', text: 'こんにちは', lang: 'ja' });
  state.events.push({ type: 'final', text: 'こんにちは', lang: 'ja' });
  await sleep(150);

  const ready = received.find((msg) => msg.type === 'ytlt:stt-status' && msg.state === 'ready');
  assert.ok(ready, 'ready-Status fehlt');
  assert.equal(ready.backend, 'qwen3-asr');
  assert.equal(ready.model, 'Qwen/Qwen3-ASR-1.7B');

  const segments = received.filter((msg) => msg.type === 'ytlt:stt');
  assert.deepEqual(
    segments.map((msg) => [msg.kind, msg.text]),
    [
      ['partial', 'こんにちは'],
      ['final', 'こんにちは']
    ]
  );

  port.disconnected();
  await sleep(40);
});

test('Audio wird per HTTP hochgeladen, auch was vor dem Verbindungsaufbau kam', async () => {
  const { state, fakeFetch } = createServer();
  const listeners = loadBackground(settingsFor('http://127.0.0.1:8765'), fakeFetch);

  const { port } = createPort();
  listeners.connect(port);
  port.handle({ type: 'open', language: '' });
  port.handle({ type: 'pcm', buffer: new ArrayBuffer(640) });
  port.handle({ type: 'pcm', buffer: new ArrayBuffer(320) });
  await sleep(400);

  assert.equal(state.audioBytes, 960, 'gepufferte Frames wurden hochgeladen');
  assert.ok(state.audioPosts >= 1);

  port.handle({ type: 'pcm', buffer: new ArrayBuffer(320) });
  await sleep(300);
  assert.equal(state.audioBytes, 1280, 'laufende Frames gehen direkt mit');

  port.disconnected();
  await sleep(30);
  assert.ok(state.deleted, 'Session wird beim Trennen beendet');
});

test('Nicht erreichbarer Server meldet Fehler und schließt die Session', async () => {
  const fakeFetch = async () => {
    throw new TypeError('NetworkError when attempting to fetch resource.');
  };
  const listeners = loadBackground(settingsFor('http://127.0.0.1:8765'), fakeFetch);

  const { port, received } = createPort();
  listeners.connect(port);
  port.handle({ type: 'open', language: '' });
  await sleep(60);

  const error = received.find((msg) => msg.type === 'ytlt:stt-status' && msg.state === 'error');
  assert.ok(error, 'Fehlermeldung fehlt');
  assert.match(error.message, /nicht erreichbar/);
  assert.ok(
    received.some((msg) => msg.type === 'ytlt:stt-status' && msg.state === 'closed'),
    'Content-Script bekommt "closed", damit es erneut versucht'
  );
});
