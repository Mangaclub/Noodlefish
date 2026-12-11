/* global YTLT_LANGUAGES, ytltLangName, YTLTI18n */
'use strict';

const $ = (id) => document.getElementById(id);
const t = (key, subs) => YTLTI18n.t(key, subs);

let settings = null;

function fillLanguageSelect(select, value) {
  select.innerHTML = '';
  for (const lang of YTLT_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = ytltLangName(lang.code);
    select.appendChild(opt);
  }
  if (value && !Array.from(select.options).some((o) => o.value === value)) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = ytltLangName(value);
    select.appendChild(opt);
  }
  select.value = value;
}

async function loadSettings() {
  let stored = null;
  try {
    const res = await browser.runtime.sendMessage({ type: 'ytlt:get-settings' });
    if (res && res.ok && res.settings) stored = res.settings;
  } catch (err) {
    /* ignore */
  }
  if (!stored) {
    try {
      const got = await browser.storage.local.get('settings');
      stored = (got && got.settings) || {};
    } catch (err) {
      stored = {};
    }
  }
  settings = stored;
  return stored;
}

function providerLabel(provider) {
  if (provider === 'openai') return t('provider.openai');
  if (provider === 'nmt') return t('provider.nmt');
  return t('provider.ollama');
}

function render() {
  if (!settings) return;
  $('incomingEnabled').checked = !!settings.incomingEnabled;
  $('outgoingEnabled').checked = !!settings.outgoingEnabled;
  $('sttEnabled').checked = !!settings.sttEnabled;
  $('providerLine').textContent =
    providerLabel(settings.provider) +
    ' · ' + (settings.model || t('popup.noModel')) +
    ' · ' + ytltLangName(settings.chatTargetLang) + ' ⇄ ' + ytltLangName(settings.outgoingTargetLang);
}

async function persist(patch) {
  settings = Object.assign({}, settings, patch);
  render();
  try {
    await browser.storage.local.set({ settings });
    $('status').textContent = t('popup.saved');
  } catch (err) {
    $('status').textContent = t('popup.error', [err.message]);
  }
}

async function onTest() {
  $('status').textContent = t('popup.testing');
  const res = await browser.runtime.sendMessage({ type: 'ytlt:test' }).catch((err) => ({
    ok: false,
    error: err.message
  }));
  if (res && res.ok) {
    $('status').textContent = t('popup.testOk', [res.ms, res.translation]);
  } else {
    $('status').textContent = t('popup.error', [(res && res.error) || '-']);
  }
}

async function init() {
  const stored = await loadSettings();
  YTLTI18n.setLocale(stored.uiLanguage || 'auto');
  YTLTI18n.apply(document);

  fillLanguageSelect($('chatTargetLang'), stored.chatTargetLang || 'de');
  fillLanguageSelect($('outgoingTargetLang'), stored.outgoingTargetLang || 'en');
  render();

  $('incomingEnabled').addEventListener('change', (e) => persist({ incomingEnabled: e.target.checked }));
  $('outgoingEnabled').addEventListener('change', (e) => persist({ outgoingEnabled: e.target.checked }));
  $('sttEnabled').addEventListener('change', (e) => persist({ sttEnabled: e.target.checked }));
  $('chatTargetLang').addEventListener('change', (e) => persist({ chatTargetLang: e.target.value }));
  $('outgoingTargetLang').addEventListener('change', (e) => persist({ outgoingTargetLang: e.target.value }));

  $('test').addEventListener('click', onTest);
  $('options').addEventListener('click', () => {
    browser.runtime.openOptionsPage();
    window.close();
  });
}

init();