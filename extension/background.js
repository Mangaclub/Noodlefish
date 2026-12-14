/* global YTLT_LANGUAGES, YTLTI18n, ytltLangNameEn */
'use strict';

const DEFAULT_SETTINGS = {
  provider: 'ollama',            // 'ollama' | 'openai' (LM Studio, llama.cpp, vLLM …) | 'nmt' (NLLB)
  baseUrl: 'http://127.0.0.1:11434',
  model: 'gemma3:4b',
  apiKey: '',
  keepAlive: '30m',
  timeoutMs: 20000,
  concurrency: 2,
  uiLanguage: 'auto',
  translationStyle: 'natural',   // 'natural' | 'neutral' | 'strict' | 'cold'

  chatSourceLang: 'auto',
  chatTargetLang: 'de',
  incomingEnabled: true,
  incomingDisplay: 'below',      // 'below' | 'replace'

  outgoingEnabled: true,
  outgoingTargetLang: 'en',
  autoSend: true,

  sttEnabled: false,
  sttUrl: 'http://127.0.0.1:8765',
  sttSourceLang: 'auto',
  sttTranslate: true,
  sttTranslatePartials: true,
  sttFontSize: 22,
  sttShowOriginal: true,
  sttPosition: 'bottom',
  sttHistory: 5,
  sttAutoHideSec: 20,
  sttLayout: 'window',
  sttWindow: null,          // 'bottom' | 'top'
  sttSpeakerColors: ['#3ea6ff', '#ff7b72', '#7ee787', '#ffb757', '#c792ea', '#4dd0e1']
};

/* ------------------------------------------------------------------ */
/* Einstellungen                                                       */
/* ------------------------------------------------------------------ */

let settingsCache = null;

const t = (key, subs) => (typeof YTLTI18n !== 'undefined' ? YTLTI18n.t(key, subs) : key);

async function getSettings() {
  if (settingsCache) return settingsCache;
  let stored = {};
  try {
    const got = await browser.storage.local.get('settings');
    stored = (got && got.settings) || {};
  } catch (err) {
    console.warn('[YTLT] Einstellungen nicht lesbar', err);
  }
  settingsCache = Object.assign({}, DEFAULT_SETTINGS, stored);
  concurrencyLimit = Math.max(1, Math.min(6, Number(settingsCache.concurrency) || 2));
  if (typeof YTLTI18n !== 'undefined') YTLTI18n.setLocale(settingsCache.uiLanguage || 'auto');
  return settingsCache;
}

browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) {
    settingsCache = Object.assign({}, DEFAULT_SETTINGS, changes.settings.newValue || {});
    concurrencyLimit = Math.max(1, Math.min(6, Number(settingsCache.concurrency) || 2));
    if (typeof YTLTI18n !== 'undefined') YTLTI18n.setLocale(settingsCache.uiLanguage || 'auto');
  }
});

/* ------------------------------------------------------------------ */
/* Übersetzungs-Cache (LRU)                                            */
/* ------------------------------------------------------------------ */

const CACHE_MAX = 4000;
const translationCache = new Map();

function cacheKey(style, from, to, text) {
  return style + '\u0000' + from + '\u0000' + to + '\u0000' + text;
}

function cacheGet(style, from, to, text) {
  const key = cacheKey(style, from, to, text);
  if (!translationCache.has(key)) return null;
  const value = translationCache.get(key);
  translationCache.delete(key);
  translationCache.set(key, value);
  return value;
}

function cachePut(style, from, to, text, value) {
  const key = cacheKey(style, from, to, text);
  translationCache.delete(key);
  translationCache.set(key, value);
  while (translationCache.size > CACHE_MAX) {
    const oldest = translationCache.keys().next();
    if (oldest.done) break;
    translationCache.delete(oldest.value);
  }
}

/* ------------------------------------------------------------------ */
/* Nebenläufigkeits-Begrenzung                                         */
/* ------------------------------------------------------------------ */

let activeRequests = 0;
let concurrencyLimit = 2;
const requestWaiters = [];

function withSlot(task) {
  return new Promise((resolve, reject) => {
    const start = () => {
      activeRequests += 1;
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          activeRequests -= 1;
          const next = requestWaiters.shift();
          if (next) next();
        });
    };
    if (activeRequests < concurrencyLimit) start();
    else requestWaiters.push(start);
  });
}

/* ------------------------------------------------------------------ */
/* LLM-Provider                                                        */
/* ------------------------------------------------------------------ */

function joinUrl(base, path) {
  return String(base || '').replace(/\/+$/, '') + '/' + String(path || '').replace(/^\/+/, '');
}

function trimPromptMeta(text) {
  let out = String(text == null ? '' : text);
  out = out.replace(/[\s\S]*?<\/think>/gi, '');
  out = out.replace(/<\/?think>/gi, '');
  out = out.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '');
  return out.trim();
}

async function readErrorBody(res) {
  try {
    const text = await res.text();
    return text.slice(0, 300);
  } catch (err) {
    return '';
  }
}

async function chat(messages, opts) {
  const options = opts || {};
  const settings = await getSettings();
  if (!settings.baseUrl) throw new Error(t('error.noBaseUrl'));
  if (!settings.model) throw new Error(t('error.noModel'));

  const isOpenAI = settings.provider === 'openai';
  const timeoutMs = options.timeoutMs || Number(settings.timeoutMs) || 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = { 'Content-Type': 'application/json' };
  if (isOpenAI && settings.apiKey) headers.Authorization = 'Bearer ' + settings.apiKey;

  let url;
  let body;
  if (isOpenAI) {
    url = joinUrl(settings.baseUrl, '/v1/chat/completions');
    body = {
      model: settings.model,
      messages,
      stream: false,
      temperature: options.temperature == null ? 0 : options.temperature,
      max_tokens: options.maxTokens || 1024
    };
  } else {
    url = joinUrl(settings.baseUrl, '/api/chat');
    body = {
      model: settings.model,
      messages,
      stream: false,
      think: false,
      keep_alive: settings.keepAlive || '30m',
      options: {
        temperature: options.temperature == null ? 0 : options.temperature,
        num_predict: options.maxTokens || 1024
      }
    };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!res.ok) {
      const detail = await readErrorBody(res);
      throw new Error('Provider HTTP ' + res.status + (detail ? ': ' + detail : ''));
    }
    const data = await res.json();
    let content = null;
    if (isOpenAI) {
      const choice = data && data.choices && data.choices[0];
      content = choice && choice.message ? choice.message.content : null;
    } else {
      content = data && data.message ? data.message.content : null;
    }
    if (typeof content !== 'string') throw new Error(t('error.unexpected'));
    return trimPromptMeta(content);
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(t('error.timeout', [Math.round(timeoutMs / 1000)]));
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Prompt-Aufbau und Antwort-Parsing                                   */
/* ------------------------------------------------------------------ */

function normalizeSource(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

const TRANSLATION_STYLES = ['natural', 'neutral', 'strict', 'cold'];

function normalizeStyle(value) {
  const text = String(value == null ? '' : value).trim().toLowerCase();
  return TRANSLATION_STYLES.includes(text) ? text : 'natural';
}

/**
 * Stilregeln (Regeln 3..6 im Prompt).
 * natural = Ton und Slang erhalten, neutral = sachlich, strict = wörtlich,
 * cold = wörtlich und emotionslos (Maschinenübersetzung).
 */
function styleRules(style) {
  if (style === 'neutral') {
    return [
      'Use a neutral, factual register: clear and faithful, without adding slang, politeness or emotion, and without making the text more formal than the original.',
      'Translate laughter, filler words and interjections plainly by their meaning (for example "lol", "haha" or "(laughs)") instead of imitating or expanding them.',
      'Keep kaomoji, emoticons and reaction words such as 8888, o7, gg as they are.',
      'Do not add explanations, notes, quotes or speaker names.'
    ];
  }
  if (style === 'strict') {
    return [
      'Translate literally and completely: stay as close to the original wording and sentence structure as the target language allows. Do not paraphrase, shorten, add or omit anything.',
      'Translate every word by its literal meaning, including slang, filler words and laughter words (for example w / 草 / 笑 / ㅋㅋ as "laugh", not as "lol" or an emoji).',
      'Keep kaomoji, emoticons and reaction words such as 8888, o7, gg unchanged.',
      'Do not add explanations, notes, quotes or speaker names; do not soften, censor or comment on the content.'
    ];
  }
  if (style === 'cold') {
    return [
      'Translate word by word in a cold, purely factual tone: no emotion, no embellishment, no added politeness, no paraphrase, nothing added or left out.',
      'Slang, filler words and laughter are rendered by their plain literal meaning (for example "laugh"), never as "lol", slang or emoji of your own choosing.',
      'Do not add exclamation marks, intensifiers or punctuation that is not in the original; keep kaomoji and emoticons exactly as they are.',
      'Do not add explanations, notes, quotes or speaker names.'
    ];
  }
  return [
    'Keep the voice of the original: same register, same level of politeness, same amount of slang, swearing, caps and punctuation. Never make a casual line formal or a rude line polite.',
    'Laughter stays laughter: w / ww / www / 草 / 笑 / ㅋㅋ / 555 become the natural laugh of the target language (lol, haha, 😂, ...) - never a literal translation and never an explanation.',
    'Keep kaomoji, emoticons and reaction words such as 8888, o7, gg as they are.',
    'Do not add explanations, notes, quotes or speaker names; do not soften, censor or comment on the content.'
  ];
}

function buildPrompt(texts, fromCode, toCode, style) {
  const toName = ytltLangNameEn(toCode) || String(toCode || 'English');
  const fromName = ytltLangNameEn(fromCode);
  const origin = fromName
    ? 'from ' + fromName
    : '(auto-detect the source language of each message)';

  const rules = [
    'Output exactly ' + texts.length + ' line(s). Each line starts with the same number as the input followed by ") ".',
    'Translate only the message content. Keep usernames, @mentions, URLs, numbers and emoji unchanged.'
  ]
    .concat(styleRules(normalizeStyle(style)))
    .concat([
      'Never merge, split or reorder messages.',
      'If a message is already in ' + toName + ', repeat it unchanged.',
      'Output only the numbered lines.'
    ]);

  const system = [
    'You translate live chat messages and livestream subtitles.',
    'Translate each numbered message ' + origin + ' into ' + toName + '.',
    'Rules:'
  ]
    .concat(rules.map((rule, index) => (index + 1) + '. ' + rule))
    .concat([''])
    .join('\n');

  const user = texts.map((t, i) => (i + 1) + ') ' + t).join('\n');
  return { system, user };
}

function parseNumbered(raw, expected) {
  const out = new Array(expected).fill(null);
  const re = /^\s*(\d{1,3})\s*[).:]\s*([\s\S]*)$/;
  let found = 0;
  for (const line of String(raw).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = re.exec(trimmed);
    if (!match) continue;
    const index = parseInt(match[1], 10) - 1;
    if (index >= 0 && index < expected && out[index] === null) {
      out[index] = match[2].trim();
      found += 1;
    }
  }
  if (found < expected) return null;
  return out;
}

function stripSinglePrefix(raw) {
  return String(raw || '')
    .replace(/^\s*\d{1,3}\s*[).:]\s*/, '')
    .replace(/^["'„«»]|["'“”«»]$/g, '')
    .trim();
}

async function requestBatch(texts, from, to, style) {
  const prompt = buildPrompt(texts, from, to, style);
  const raw = await withSlot(() =>
    chat(
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ],
      { temperature: 0, maxTokens: Math.min(1024, 96 + texts.length * 160) }
    )
  );
  const parsed = parseNumbered(raw, texts.length);
  if (!parsed) throw new Error(t('error.noResponse'));
  return parsed;
}

async function requestSingle(text, from, to, style) {
  const prompt = buildPrompt([text], from, to, style);
  const raw = await withSlot(() =>
    chat(
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ],
      { temperature: 0, maxTokens: 512 }
    )
  );
  const parsed = parseNumbered(raw, 1);
  const value = parsed ? parsed[0] : stripSinglePrefix(raw);
  if (!value) throw new Error(t('error.empty'));
  return value;
}

/* ------------------------------------------------------------------ */
/* NMT-Server (NLLB / klassische Text-zu-Text-Modelle)                 */
/* ------------------------------------------------------------------ */

async function nmtTranslate(texts, from, to, settings) {
  const url = joinUrl(settings.baseUrl, '/translate');
  const timeoutMs = Number(settings.timeoutMs) || 20000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, source: from || 'auto', target: to }),
      signal: controller.signal
    });

    if (!res.ok) {
      let detail = '';
      try {
        const body = await res.json();
        detail = body && body.detail ? String(body.detail) : '';
        if (Array.isArray(detail)) detail = JSON.stringify(detail);
      } catch (err) {
        detail = '';
      }
      throw new Error('NMT HTTP ' + res.status + (detail ? ': ' + detail : ''));
    }

    const data = await res.json();
    const list = Array.isArray(data.translations) ? data.translations : [];
    if (list.length !== texts.length) {
      throw new Error('NMT-Antwort unvollständig (' + list.length + '/' + texts.length + ')');
    }
    return list.map((value) => (typeof value === 'string' ? value : ''));
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(t('error.timeout', [Math.round(timeoutMs / 1000)]));
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}


/* ------------------------------------------------------------------ */
/* Öffentliche Übersetzungs-API                                        */
/* ------------------------------------------------------------------ */

async function translateTexts(texts, from, to) {
  const settings = await getSettings();
  const style = normalizeStyle(settings.translationStyle);
  const results = new Array(texts.length).fill(null);
  const failed = [];
  const todo = [];

  for (let i = 0; i < texts.length; i += 1) {
    const raw = typeof texts[i] === 'string' ? texts[i] : '';
    if (!raw.trim()) {
      results[i] = raw;
      continue;
    }
    const cached = cacheGet(style, from, to, raw);
    if (cached != null) {
      results[i] = cached;
      continue;
    }
    todo.push(i);
  }
  if (!todo.length) return { translations: results, failed, error: null };

  let lastError = null;
  const useNmt = settings.provider === 'nmt';

  // Dedizierte NMT-Modelle übersetzen echte Batches; kein Prompt-Overhead nötig.
  const chunkLimit = useNmt ? 24 : 8;
  const charLimit = useNmt ? 4800 : 2400;

  const chunks = [];
  let current = [];
  let size = 0;
  for (const index of todo) {
    const len = normalizeSource(texts[index]).length;
    if (current.length >= chunkLimit || size + len > charLimit) {
      if (current.length) chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(index);
    size += len;
  }
  if (current.length) chunks.push(current);

  await Promise.all(
    chunks.map(async (indices) => {
      const sources = indices.map((i) => normalizeSource(texts[i]).slice(0, 900));

      if (useNmt) {
        try {
          const translated = await withSlot(() => nmtTranslate(sources, from, to, settings));
          indices.forEach((i, k) => {
            results[i] = translated[k];
          });
        } catch (err) {
          lastError = err && err.message ? err.message : String(err);
        }
        return;
      }

      let parsed = null;
      try {
        parsed = await requestBatch(sources, from, to, style);
      } catch (err) {
        lastError = err && err.message ? err.message : String(err);
      }

      if (parsed) {
        indices.forEach((i, k) => {
          results[i] = parsed[k];
        });
        return;
      }

      const singles = await Promise.all(
        indices.map(async (i, k) => {
          try {
            return await requestSingle(sources[k], from, to, style);
          } catch (err) {
            lastError = err && err.message ? err.message : String(err);
            return null;
          }
        })
      );
      indices.forEach((i, k) => {
        results[i] = singles[k];
      });
    })
  );

  for (let i = 0; i < texts.length; i += 1) {
    const raw = typeof texts[i] === 'string' ? texts[i] : '';
    if (!raw.trim()) {
      // Leerzeichen/Leerzeilen sind keine Fehler – unverändert durchreichen.
      results[i] = texts[i];
      continue;
    }
    const value = results[i];
    if (typeof value === 'string' && value.trim()) {
      cachePut(style, from, to, texts[i], value);
    } else {
      failed.push(i);
      results[i] = texts[i];
    }
  }

  return { translations: results, failed, error: lastError };
}

/* ------------------------------------------------------------------ */
/* Modellliste / Verbindungstest                                       */
/* ------------------------------------------------------------------ */

async function listModels() {
  const settings = await getSettings();
  const base = String(settings.baseUrl || '').replace(/\/+$/, '');
  const headers = {};
  if (settings.provider === 'openai' && settings.apiKey) {
    headers.Authorization = 'Bearer ' + settings.apiKey;
  }
  try {
    if (settings.provider === 'nmt') {
      const res = await fetch(base + '/health', { headers });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const models = data && data.model ? [data.model] : [];
      return { ok: true, models };
    }
    if (settings.provider === 'openai') {
      const res = await fetch(base + '/v1/models', { headers });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const models = (data.data || []).map((m) => m.id).filter(Boolean);
      return { ok: true, models: models.sort() };
    }
    const res = await fetch(base + '/api/tags', { headers });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name || m.model).filter(Boolean);
    return { ok: true, models: models.sort() };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

async function testConnection() {
  const settings = await getSettings();
  const sample = t('test.sample');
  const started = Date.now();
  try {
    const res = await translateTexts([sample], settings.chatSourceLang, settings.chatTargetLang);
    const value = res.translations[0];
    if (res.failed && res.failed.length) {
      throw new Error(res.error || t('error.translateFailed'));
    }
    return {
      ok: true,
      model: settings.model,
      provider: settings.provider,
      ms: Date.now() - started,
      sample,
      translation: value
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

async function ensurePermission(rawUrl) {
  let origin;
  try {
    origin = new URL(rawUrl).origin + '/*';
  } catch (err) {
    return { ok: false, error: t('error.invalidUrl') };
  }
  try {
    if (await browser.permissions.contains({ origins: [origin] })) return { ok: true };
    const granted = await browser.permissions.request({ origins: [origin] });
    return { ok: !!granted };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

/* ------------------------------------------------------------------ */
/* Audio-Brücke: Content-Script <-> lokaler STT-Server (HTTP)         */
/* ------------------------------------------------------------------ */

// Firefox stuft ws:// aus Erweiterungen heraus immer auf wss:// hoch (TLS-ClientHello),
// der lokale Server spricht aber kein TLS. Der Audio-Kanal läuft deshalb über HTTP:
// POST /session, Audio per POST, Ereignisse per Long-Poll.

const audioSessions = new Set();
const AUDIO_BATCH_MS = 120;
const AUDIO_BATCH_BYTES = 32 * 1024;
const EVENT_WAIT_S = 10;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createAudioSession(port) {
  const session = {
    port,
    base: '',
    id: null,
    open: false,
    closed: false,
    pending: [],
    pendingBytes: 0,
    queue: [],
    eventIndex: 0,
    language: ''
  };
  audioSessions.add(session);
  return session;
}

// Antworten gehen über den offenen Port zurück: das Content-Script hört nur dort
// (port.onMessage), nicht auf runtime.onMessage.
function notifyTab(session, payload) {
  if (!session.port) return;
  try {
    session.port.postMessage(payload);
  } catch (err) {
    /* Port geschlossen */
  }
}

/** ws://… bzw. wss://… als Serveradresse akzeptieren und auf HTTP abbilden. */
function httpBaseFrom(configured) {
  try {
    const parsed = new URL(configured);
    const secure = parsed.protocol === 'https:' || parsed.protocol === 'wss:';
    return (secure ? 'https://' : 'http://') + parsed.host;
  } catch (err) {
    return 'http://127.0.0.1:8765';
  }
}

function closeAudioSession(session) {
  if (session.closed) return;
  const wasOpen = session.open;
  const base = session.base;
  const id = session.id;
  session.closed = true;
  session.open = false;
  session.pending = [];
  session.pendingBytes = 0;
  session.queue = [];
  audioSessions.delete(session);
  if (wasOpen && id && base) {
    try {
      fetch(base + '/session/' + id, { method: 'DELETE' }).catch(() => {});
    } catch (err) {
      /* ignore */
    }
  }
}

function failAudioSession(session, message) {
  notifyTab(session, { type: 'ytlt:stt-status', state: 'error', message });
  notifyTab(session, { type: 'ytlt:stt-status', state: 'closed' });
  closeAudioSession(session);
}

async function openAudioSession(session) {
  const settings = await getSettings();
  if (session.closed) return;

  session.base = httpBaseFrom(settings.sttUrl);

  let info;
  try {
    const res = await fetch(session.base + '/session', { method: 'POST' });
    if (res.status === 404) {
      failAudioSession(
        session,
        t('error.sttTooOld', [session.base])
      );
      return;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    info = await res.json();
  } catch (err) {
    failAudioSession(session, t('error.sttUnreachable', [session.base]));
    return;
  }

  const id = info && typeof info.id === 'string' ? info.id : '';
  if (!id) {
    failAudioSession(session, t('error.sttNoSession'));
    return;
  }

  session.id = id;
  session.open = true;

  // Vor dem Start gepufferte Frames übernehmen.
  session.queue = session.pending.slice();
  session.pending = [];
  session.pendingBytes = 0;

  notifyTab(session, { type: 'ytlt:stt-status', state: 'open' });
  notifyTab(session, {
    type: 'ytlt:stt-status',
    state: 'ready',
    backend: info.backend || null,
    model: info.model || null,
    streaming: !!info.streaming
  });

  if (session.language) postConfig(session, session.language);
  pumpAudio(session);
  pollEvents(session);
}

function postConfig(session, language) {
  if (!session.open || !session.id) return;
  fetch(session.base + '/session/' + session.id + '/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: language || '' })
  }).catch(() => {});
}

async function pumpAudio(session) {
  while (!session.closed && session.open) {
    if (!session.queue.length) {
      await sleep(40);
      continue;
    }
    await sleep(AUDIO_BATCH_MS);
    if (session.closed || !session.open) return;

    let size = 0;
    const parts = [];
    while (session.queue.length && size < AUDIO_BATCH_BYTES) {
      const chunk = session.queue.shift();
      parts.push(chunk);
      size += chunk.byteLength;
    }
    if (!size) continue;

    const merged = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) {
      merged.set(new Uint8Array(part), offset);
      offset += part.byteLength;
    }

    try {
      const res = await fetch(session.base + '/session/' + session.id + '/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: merged
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (err) {
      if (session.closed) return;
      failAudioSession(session, t('error.audioUpload', [(err && err.message) || err]));
      return;
    }
  }
}

async function pollEvents(session) {
  while (!session.closed && session.open) {
    const url =
      session.base +
      '/session/' +
      session.id +
      '/events?since=' +
      session.eventIndex +
      '&wait=' +
      EVENT_WAIT_S;

    let payload;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), (EVENT_WAIT_S + 10) * 1000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      payload = await res.json();
    } catch (err) {
      if (session.closed || !session.open) return;
      failAudioSession(
        session,
        'STT-Verbindung verloren (' + ((err && err.message) || err) + ')'
      );
      return;
    }

    if (payload && typeof payload.next === 'number') session.eventIndex = payload.next;
    const events = payload && Array.isArray(payload.events) ? payload.events : [];
    for (const event of events) {
      if (!event || typeof event.type !== 'string') continue;
      if (event.type === 'partial' || event.type === 'final') {
        notifyTab(session, {
          type: 'ytlt:stt',
          kind: event.type,
          text: typeof event.text === 'string' ? event.text : '',
          lang: event.lang || null,
          speaker: Number.isFinite(Number(event.speaker)) ? Number(event.speaker) : null
        });
      } else if (event.type === 'error') {
        notifyTab(session, {
          type: 'ytlt:stt-status',
          state: 'error',
          message: event.message || 'STT-Fehler'
        });
      }
    }
  }
}

browser.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ytlt:audio') return;

  const session = createAudioSession(port);
  let startRequested = false;

  port.onMessage.addListener((msg) => {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'open') {
      session.language = typeof msg.language === 'string' ? msg.language : '';
      if (!startRequested) {
        startRequested = true;
        openAudioSession(session);
      }
      return;
    }

    if (msg.type === 'config') {
      session.language = typeof msg.language === 'string' ? msg.language : session.language;
      postConfig(session, session.language);
      return;
    }

    if (msg.type === 'pcm' && msg.buffer instanceof ArrayBuffer) {
      if (!session.open) {
        if (session.pendingBytes < 3 * 1024 * 1024) {
          session.pending.push(msg.buffer);
          session.pendingBytes += msg.buffer.byteLength;
        }
        return;
      }
      if (session.queue.length < 400) session.queue.push(msg.buffer);
      return;
    }

    if (msg.type === 'flush' && session.open && session.id) {
      fetch(session.base + '/session/' + session.id + '/flush', { method: 'POST' }).catch(() => {});
    }
  });

  port.onDisconnect.addListener(() => {
    closeAudioSession(session);
  });
});

/* ------------------------------------------------------------------ */
/* Nachrichten-Router                                                  */
/* ------------------------------------------------------------------ */

browser.runtime.onMessage.addListener((msg, _sender) => {
  if (!msg || typeof msg.type !== 'string') return undefined;

  switch (msg.type) {
    case 'ytlt:get-settings':
      return getSettings().then((settings) => ({
        ok: true,
        settings,
        languages: typeof YTLT_LANGUAGES !== 'undefined' ? YTLT_LANGUAGES : []
      }));

    case 'ytlt:translate': {
      const texts = Array.isArray(msg.texts) ? msg.texts : [];
      if (!texts.length) return Promise.resolve({ ok: true, translations: [], failed: [] });
      const from = msg.from || 'auto';
      const to = msg.to || 'de';
      return translateTexts(texts, from, to).then((res) => ({
        ok: !res.error,
        translations: res.translations,
        failed: res.failed,
        error: res.error
      }));
    }

    case 'ytlt:models':
      return listModels();

    case 'ytlt:test':
      return testConnection();

    case 'ytlt:permission':
      return ensurePermission(msg.url);

    case 'ytlt:clear-cache':
      translationCache.clear();
      return Promise.resolve({ ok: true });

    default:
      return undefined;
  }
});

/* Beim Beenden aufräumen */
if (browser.runtime.onSuspend) {
  browser.runtime.onSuspend.addListener(() => {
    for (const session of Array.from(audioSessions)) closeAudioSession(session);
  });
}
