/* global YTLT_LANGUAGES, ytltLangName, YTLTI18n */
'use strict';

const FALLBACK = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  model: 'gemma3:4b',
  apiKey: '',
  keepAlive: '30m',
  timeoutMs: 20000,
  concurrency: 2,
  uiLanguage: 'auto',
  translationStyle: 'natural',
  chatSourceLang: 'auto',
  chatTargetLang: 'de',
  incomingEnabled: true,
  incomingDisplay: 'below',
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
  sttWindow: null,
  sttSpeakerColors: ['#3ea6ff', '#ff7b72', '#7ee787', '#ffb757', '#c792ea', '#4dd0e1']
};

let current = Object.assign({}, FALLBACK);

const DEFAULT_SPEAKER_COLORS = ['#3ea6ff', '#ff7b72', '#7ee787', '#ffb757', '#c792ea', '#4dd0e1'];

const $ = (id) => document.getElementById(id);
const t = (key, subs) => YTLTI18n.t(key, subs);
const statusEl = $('status');
const resultEl = $('result');

function setStatus(message, kind) {
  statusEl.textContent = message;
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

function fillLanguageSelect(select, withAuto) {
  select.innerHTML = '';
  if (withAuto) {
    const opt = document.createElement('option');
    opt.value = 'auto';
    opt.textContent = ytltLangName('auto');
    select.appendChild(opt);
  }
  for (const lang of YTLT_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = ytltLangName(lang.code) + ' (' + lang.code + ')';
    select.appendChild(opt);
  }
}

function fillUiLanguageSelect(value) {
  const select = $('uiLanguage');
  select.innerHTML = '';
  for (const entry of YTLTI18n.locales()) {
    const opt = document.createElement('option');
    opt.value = entry.code;
    opt.textContent = entry.label;
    select.appendChild(opt);
  }
  select.value = value || 'auto';
}

function fillAllSelects() {
  fillLanguageSelect($('chatSourceLang'), true);
  fillLanguageSelect($('sttSourceLang'), true);
  fillLanguageSelect($('chatTargetLang'), false);
  fillLanguageSelect($('outgoingTargetLang'), false);
}

function setSelectValue(select, value, fallback) {
  const target = value == null ? fallback : value;
  if (!Array.from(select.options).some((o) => o.value === target)) {
    const opt = document.createElement('option');
    opt.value = target;
    opt.textContent = target;
    select.appendChild(opt);
  }
  select.value = target;
}

const PROVIDER_DEFAULTS = {
  ollama: 'http://127.0.0.1:11434',
  openai: 'http://127.0.0.1:8080',
  nmt: 'http://127.0.0.1:8766'
};

function providerLabel(provider) {
  if (provider === 'openai') return t('provider.openai');
  if (provider === 'nmt') return t('provider.nmt');
  return t('provider.ollama');
}

function normalizeProvider(value) {
  return value === 'openai' || value === 'nmt' ? value : 'ollama';
}

function normalizeStyle(value) {
  return ['natural', 'neutral', 'strict', 'cold'].includes(value) ? value : 'natural';
}

/** Der NMT-Server kennt keinen Stil - Auswahl dort ausgrauen. */
function syncStyleField() {
  const isNmt = normalizeProvider($('provider').value) === 'nmt';
  const select = $('translationStyle');
  if (select) select.disabled = isNmt;
  const field = $('translationStyleField');
  if (field) field.classList.toggle('is-disabled', isNmt);
}

function fillForm(settings) {
  current = Object.assign({}, FALLBACK, settings);
  $('provider').value = normalizeProvider(current.provider);
  $('baseUrl').value = current.baseUrl || '';
  $('model').value = current.model || '';
  $('apiKey').value = current.apiKey || '';
  $('keepAlive').value = current.keepAlive || '30m';
  $('timeoutMs').value = Number(current.timeoutMs) || 20000;
  $('translationStyle').value = normalizeStyle(current.translationStyle);
  syncStyleField();

  fillUiLanguageSelect(current.uiLanguage || 'auto');

  setSelectValue($('chatSourceLang'), current.chatSourceLang, 'auto');
  setSelectValue($('chatTargetLang'), current.chatTargetLang, 'de');
  setSelectValue($('outgoingTargetLang'), current.outgoingTargetLang, 'en');
  setSelectValue($('sttSourceLang'), current.sttSourceLang, 'auto');

  $('incomingEnabled').checked = !!current.incomingEnabled;
  $('incomingDisplay').value = current.incomingDisplay === 'replace' ? 'replace' : 'below';
  $('outgoingEnabled').checked = !!current.outgoingEnabled;
  $('autoSend').checked = !!current.autoSend;

  $('sttEnabled').checked = !!current.sttEnabled;
  $('sttUrl').value = current.sttUrl || '';
  $('sttTranslate').checked = !!current.sttTranslate;
  $('sttTranslatePartials').checked = !!current.sttTranslatePartials;
  $('sttShowOriginal').checked = !!current.sttShowOriginal;
  $('sttPosition').value = current.sttPosition === 'top' ? 'top' : 'bottom';
  $('sttFontSize').value = Number(current.sttFontSize) || 22;
  $('sttFontSizeOut').textContent = (Number(current.sttFontSize) || 22) + ' px';
  $('sttHistory').value = String(Number(current.sttHistory) || 5);
  $('sttAutoHideSec').value = Number.isFinite(Number(current.sttAutoHideSec)) ? Number(current.sttAutoHideSec) : 20;
  $('sttLayout').value = current.sttLayout === 'banner' ? 'banner' : 'window';
  fillSpeakerColors(current.sttSpeakerColors);
  syncLayoutFields();
}

/** Farbeingaben der Sprecher (1..6) setzen bzw. auslesen. */
function speakerColorInputs() {
  return Array.from(document.querySelectorAll('#speakerColors input[type="color"]'));
}

function normalizeColor(value, fallback) {
  const text = String(value == null ? '' : value).trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(text) ? text : fallback;
}

function fillSpeakerColors(colors) {
  const list = Array.isArray(colors) ? colors : DEFAULT_SPEAKER_COLORS;
  speakerColorInputs().forEach((input, index) => {
    input.value = normalizeColor(list[index], DEFAULT_SPEAKER_COLORS[index]);
  });
}

function readSpeakerColors() {
  return speakerColorInputs().map((input, index) => normalizeColor(input.value, DEFAULT_SPEAKER_COLORS[index]));
}

function syncLayoutFields() {
  const windowMode = $('sttLayout').value !== 'banner';
  $('sttPositionField').style.display = windowMode ? 'none' : '';
  $('sttWindowField').style.display = windowMode ? '' : 'none';
}

function readForm() {
  const next = Object.assign({}, current);
  next.provider = normalizeProvider($('provider').value);
  next.baseUrl = $('baseUrl').value.trim();
  next.model = $('model').value.trim();
  next.apiKey = $('apiKey').value.trim();
  next.keepAlive = $('keepAlive').value.trim() || '30m';
  next.timeoutMs = Math.max(1000, Math.min(120000, Number($('timeoutMs').value) || 20000));
  next.translationStyle = normalizeStyle($('translationStyle').value);
  next.uiLanguage = $('uiLanguage').value || 'auto';

  next.chatSourceLang = $('chatSourceLang').value || 'auto';
  next.chatTargetLang = $('chatTargetLang').value || 'de';
  next.outgoingTargetLang = $('outgoingTargetLang').value || 'en';
  next.sttSourceLang = $('sttSourceLang').value || 'auto';

  next.incomingEnabled = $('incomingEnabled').checked;
  next.incomingDisplay = $('incomingDisplay').value === 'replace' ? 'replace' : 'below';
  next.outgoingEnabled = $('outgoingEnabled').checked;
  next.autoSend = $('autoSend').checked;

  next.sttEnabled = $('sttEnabled').checked;
  next.sttUrl = $('sttUrl').value.trim();
  next.sttTranslate = $('sttTranslate').checked;
  next.sttTranslatePartials = $('sttTranslatePartials').checked;
  next.sttShowOriginal = $('sttShowOriginal').checked;
  next.sttPosition = $('sttPosition').value === 'top' ? 'top' : 'bottom';
  next.sttFontSize = Number($('sttFontSize').value) || 22;
  next.sttHistory = Math.max(1, Math.min(12, Number($('sttHistory').value) || 5));
  next.sttAutoHideSec = Math.max(0, Math.min(120, Number($('sttAutoHideSec').value) || 0));
  next.sttLayout = $('sttLayout').value === 'banner' ? 'banner' : 'window';
  next.sttSpeakerColors = readSpeakerColors();

  return next;
}

function originOf(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch (err) {
    return null;
  }
}

function isLoopback(url) {
  try {
    const host = new URL(url).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch (err) {
    return false;
  }
}

async function ensureHostPermission(url) {
  const origin = originOf(url);
  if (!origin || isLoopback(url)) return true;
  try {
    const pattern = origin + '/*';
    // request() muss direkt im Klick-Kontext laufen; ein await davor (etwa ein
    // contains()-Check) laesst Firefox den Nutzer-Kontext verlieren.
    return await browser.permissions.request({ origins: [pattern] });
  } catch (err) {
    return false;
  }
}

async function loadSettings() {
  try {
    const res = await browser.runtime.sendMessage({ type: 'ytlt:get-settings' });
    if (res && res.ok && res.settings) return res.settings;
  } catch (err) {
    /* ignore */
  }
  try {
    const got = await browser.storage.local.get('settings');
    if (got && got.settings) return got.settings;
  } catch (err) {
    /* ignore */
  }
  return Object.assign({}, FALLBACK);
}

function describe(settings) {
  return (
    providerLabel(settings.provider) +
    ' · ' +
    (settings.model || '-') +
    ' · ' +
    settings.baseUrl
  );
}

/** Sprache anwenden und alle generierten Texte neu aufbauen. */
function applyLanguage(settings) {
  YTLTI18n.setLocale(settings.uiLanguage || 'auto');
  YTLTI18n.apply(document);
  fillAllSelects();
  fillForm(settings);
}

async function onSave() {
  const next = readForm();

  if (!next.baseUrl) {
    setStatus(t('status.missingBaseUrl'), 'err');
    return;
  }
  if (!next.model) {
    setStatus(t('status.missingModel'), 'err');
    return;
  }

  const allowed = await ensureHostPermission(next.baseUrl);
  if (!allowed) {
    setStatus(t('status.permissionDenied', [originOf(next.baseUrl)]), 'err');
    return;
  }

  try {
    await browser.storage.local.set({ settings: next });
    current = next;
    setStatus(t('status.saved', [describe(next)]), 'ok');
  } catch (err) {
    setStatus(t('status.saveFailed', [err.message]), 'err');
  }
}

async function onTest() {
  const next = readForm();
  if (!next.baseUrl) {
    setStatus(t('status.missingBaseUrl'), 'err');
    return;
  }
  const allowed = await ensureHostPermission(next.baseUrl);
  if (!allowed) {
    setStatus(t('status.permissionDenied', [originOf(next.baseUrl)]), 'err');
    return;
  }
  await browser.storage.local.set({ settings: next });
  current = next;

  setStatus(t('status.testing'), 'busy');
  resultEl.textContent = '';

  try {
    const res = await browser.runtime.sendMessage({ type: 'ytlt:test' });
    if (res && res.ok) {
      setStatus(t('status.testOk', [res.ms, res.model]), 'ok');
      resultEl.textContent =
        t('result.input') + '        ' + res.sample + '\n' +
        t('result.translation') + '    ' + res.translation + '\n' +
        t('result.duration') + '          ' + res.ms + ' ms';
    } else {
      setStatus(t('status.error', [(res && res.error) || '-']), 'err');
      resultEl.textContent = (res && res.error) || '';
    }
  } catch (err) {
    setStatus(t('status.error', [err.message]), 'err');
  }
}

async function onLoadModels() {
  const next = readForm();
  const allowed = await ensureHostPermission(next.baseUrl);
  if (!allowed) {
    setStatus(t('status.permissionDenied', [originOf(next.baseUrl)]), 'err');
    return;
  }
  await browser.storage.local.set({ settings: next });
  current = next;

  setStatus(t('status.loadingModels'), 'busy');
  const res = await browser.runtime.sendMessage({ type: 'ytlt:models' }).catch((err) => ({
    ok: false,
    error: err.message
  }));

  const list = $('modelList');
  list.innerHTML = '';

  if (!res || !res.ok) {
    setStatus(t('status.modelsFailed', [(res && res.error) || '-']), 'err');
    return;
  }

  for (const name of res.models) {
    const opt = document.createElement('option');
    opt.value = name;
    list.appendChild(opt);
  }
  setStatus(t('status.modelsFound', [res.models.length]), 'ok');
  if (res.models.length && !$('model').value) $('model').value = res.models[0];
}

async function onClearCache() {
  await browser.runtime.sendMessage({ type: 'ytlt:clear-cache' }).catch(() => {});
  setStatus(t('status.cacheCleared'), 'ok');
}

async function onResetWindow() {
  current.sttWindow = null;
  try {
    await browser.storage.local.set({ settings: current });
    setStatus(t('status.windowReset'), 'ok');
  } catch (err) {
    setStatus(t('status.windowResetFailed', [err.message]), 'err');
  }
}

function onResetSpeakerColors() {
  fillSpeakerColors(DEFAULT_SPEAKER_COLORS);
  setStatus(t('status.colorsReset'), 'ok');
}

async function onUiLanguageChange() {
  const next = readForm();
  current = next;
  applyLanguage(next);
  try {
    await browser.storage.local.set({ settings: next });
    setStatus(t('status.uiLanguageChanged'), 'ok');
  } catch (err) {
    setStatus(t('status.saveFailed', [err.message]), 'err');
  }
}

async function init() {
  const stored = Object.assign({}, FALLBACK, await loadSettings());
  YTLTI18n.setLocale(stored.uiLanguage || 'auto');
  YTLTI18n.apply(document);
  fillAllSelects();
  fillForm(stored);
  setStatus(t('status.ready'));

  $('uiLanguage').addEventListener('change', onUiLanguageChange);

  // Basis-URL an die gewaehlte Schnittstelle anpassen, solange sie noch ein Standardwert ist.
  $('provider').addEventListener('change', () => {
    const field = $('baseUrl');
    const defaults = Object.values(PROVIDER_DEFAULTS);
    const value = field.value.trim().replace(/\/+$/, '');
    if (!value || defaults.includes(value)) {
      field.value = PROVIDER_DEFAULTS[normalizeProvider($('provider').value)];
    }
    if ($('provider').value === 'nmt') {
      setStatus(t('status.nmtHint'), 'busy');
    }
    syncStyleField();
  });

  $('sttFontSize').addEventListener('input', () => {
    $('sttFontSizeOut').textContent = $('sttFontSize').value + ' px';
  });

  $('sttLayout').addEventListener('change', syncLayoutFields);
  $('resetWindow').addEventListener('click', onResetWindow);
  $('resetSpeakerColors').addEventListener('click', onResetSpeakerColors);

  $('save').addEventListener('click', onSave);
  $('test').addEventListener('click', onTest);
  $('loadModels').addEventListener('click', onLoadModels);
  $('clearCache').addEventListener('click', onClearCache);
}

init();