/* global YTLT_LANGUAGES, YTLTSubtitleHistory, YTLTSubtitleView, YTLTFloatingWindow, YTLTI18n, ytltLangName */
/*
 * YouTube Live-Chat Übersetzer
 * - eingehende Chat-Nachrichten -> Zielsprache
 * - eigene Nachrichten -> Sprache des Streams
 * - optional: Stream-Audio -> lokaler STT-Server -> Untertitel (übersetzt)
 */
(() => {
  'use strict';

  const isTopFrame = window === window.top;

  const FALLBACK_SETTINGS = {
    provider: 'ollama',
    chatSourceLang: 'auto',
    chatTargetLang: 'de',
    incomingEnabled: true,
    incomingDisplay: 'below',
    outgoingEnabled: true,
    outgoingTargetLang: 'en',
    autoSend: true,
    sttEnabled: false,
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
    sttSpeakerColors: ['#3ea6ff', '#ff7b72', '#7ee787', '#ffb757', '#c792ea', '#4dd0e1'],
    uiLanguage: 'auto'
  };

  let settings = null;

  const t = (key, subs) => (typeof YTLTI18n !== 'undefined' ? YTLTI18n.t(key, subs) : key);
  /** Oberflächensprache aus den Einstellungen übernehmen. */
  function applyLocale() {
    if (typeof YTLTI18n === 'undefined') return;
    YTLTI18n.setLocale((settings && settings.uiLanguage) || 'auto');
  }

  const MESSAGE_SELECTOR = [
    'yt-live-chat-text-message-renderer',
    'yt-live-chat-paid-message-renderer',
    'yt-live-chat-membership-item-renderer'
  ].join(', ');

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const normalize = (value) =>
    String(value == null ? '' : value)
      .replace(/\u200b/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  async function bg(payload) {
    try {
      return await browser.runtime.sendMessage(payload);
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  }

  /* ================================================================== */
  /* Eingehender Chat                                                    */
  /* ================================================================== */

  const chatQueue = new Map();
  let chatFlushTimer = null;
  let chatRootEl = null;
  let chatObserver = null;
  let scanQueued = false;
  let lastScanAt = 0;

  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    setTimeout(() => {
      scanQueued = false;
      try {
        scanChat();
      } catch (err) {
        console.warn('[YTLT] scan', err);
      }
    }, 50);
  }

  function ensureChatObserver() {
    const root =
      document.querySelector('yt-live-chat-item-list-renderer #items') ||
      document.querySelector('yt-live-chat-item-list-renderer');

    if (!root) {
      if (chatRootEl && !chatRootEl.isConnected) {
        chatRootEl = null;
        if (chatObserver) {
          chatObserver.disconnect();
          chatObserver = null;
        }
      }
      return;
    }

    if (root !== chatRootEl) {
      if (chatObserver) chatObserver.disconnect();
      chatRootEl = root;
      chatObserver = new MutationObserver(scheduleScan);
      chatObserver.observe(root, { childList: true, subtree: true, characterData: true });
      scheduleScan();
    }
  }

  function scanChat() {
    if (!settings || !settings.incomingEnabled) return;
    lastScanAt = Date.now();

    const nodes = document.querySelectorAll(MESSAGE_SELECTOR);
    // Nur das sichtbare Ende des Chats übersetzen (Performance).
    const start = Math.max(0, nodes.length - 80);
    for (let i = start; i < nodes.length; i += 1) {
      try {
        processMessageNode(nodes[i]);
      } catch (err) {
        /* einzelne Nachricht überspringen */
      }
    }
  }

  function processMessageNode(node) {
    if (!node || node.nodeType !== 1) return;

    const messageEl = node.querySelector('#message') || node.querySelector('#header-subtext');
    if (!messageEl) return;

    const text = normalize(messageEl.textContent);
    if (!text) {
      if (node.__ytltEl && node.__ytltEl.isConnected) node.__ytltEl.remove();
      return;
    }

    if (node.__ytlt && node.__ytlt.text === text) {
      if (settings.incomingDisplay === 'replace') node.classList.add('ytlt-replace');
      else node.classList.remove('ytlt-replace');
      return;
    }

    let target = node.__ytltEl;
    if (!target || !target.isConnected) {
      target = document.createElement('div');
      target.className = 'ytlt-tr ytlt-pending';
      messageEl.insertAdjacentElement('afterend', target);
      node.__ytltEl = target;
    }
    target.textContent = '…';
    target.classList.add('ytlt-pending');
    target.classList.remove('ytlt-error');

    node.classList.toggle('ytlt-replace', settings.incomingDisplay === 'replace');

    const token = (node.__ytltToken || 0) + 1;
    node.__ytltToken = token;
    node.__ytlt = { text };

    enqueueTranslation(text, node, token);
  }

  function enqueueTranslation(text, node, token) {
    let targets = chatQueue.get(text);
    if (!targets) {
      targets = [];
      chatQueue.set(text, targets);
    }
    targets.push({ node, token });

    if (chatFlushTimer) return;
    chatFlushTimer = setTimeout(() => {
      chatFlushTimer = null;
      flushChatQueue();
    }, 140);
  }

  async function flushChatQueue() {
    if (!settings) return;
    const batch = Array.from(chatQueue.entries());
    chatQueue.clear();
    if (!batch.length) return;

    const from = settings.chatSourceLang || 'auto';
    const to = settings.chatTargetLang || 'de';
    const sourceLang = from;
    const targetLang = to;

    // In Portionen an den Hintergrund schicken (max. 16 Zeilen pro Aufruf).
    for (let offset = 0; offset < batch.length; offset += 16) {
      const slice = batch.slice(offset, offset + 16);
      const texts = slice.map((entry) => entry[0]);
      const res = await bg({ type: 'ytlt:translate', from: sourceLang, to: targetLang, texts });
      const translations = (res && Array.isArray(res.translations) && res.translations) || [];
      slice.forEach((entry, index) => {
        const [sourceText, targets] = entry;
        const translated = translations[index];
        for (const item of targets) {
          applyTranslation(item.node, item.token, translated, sourceText);
        }
      });
    }
  }

  function applyTranslation(node, token, translated, sourceText) {
    if (!node || node.__ytltToken !== token) return;
    const el = node.__ytltEl;
    if (!el || !el.isConnected) return;

    el.classList.remove('ytlt-pending');
    const clean = normalize(translated);

    if (clean) {
      el.classList.remove('ytlt-error');
      el.textContent = clean;
    } else {
      el.classList.add('ytlt-error');
      el.textContent = t('chat.error');
    }
    node.__ytlt = { text: sourceText };
  }

  function stripTranslations() {
    chatQueue.clear();
    if (chatFlushTimer) {
      clearTimeout(chatFlushTimer);
      chatFlushTimer = null;
    }
    for (const el of Array.from(document.querySelectorAll('.ytlt-tr'))) el.remove();
    for (const node of Array.from(document.querySelectorAll(MESSAGE_SELECTOR))) {
      delete node.__ytlt;
      delete node.__ytltEl;
      delete node.__ytltToken;
      node.classList.remove('ytlt-replace');
    }
  }

  /* ================================================================== */
  /* Ausgehender Chat                                                    */
  /* ================================================================== */

  let outboundBusy = false;
  let lastOutgoing = '';
  let syntheticEnter = false;

  function findComposer() {
    return document.querySelector('yt-live-chat-message-input-renderer');
  }

  function findInputField() {
    return (
      document.querySelector('yt-live-chat-message-input-renderer #input[contenteditable]') ||
      document.querySelector('yt-live-chat-text-input-field-renderer #input[contenteditable]') ||
      document.querySelector('yt-live-chat-message-input-renderer #input') ||
      document.querySelector('div#input[contenteditable="true"]')
    );
  }

  function findSendButton() {
    return (
      document.querySelector('yt-live-chat-message-input-renderer #send-button button') ||
      document.querySelector('#send-button button') ||
      document.querySelector('yt-live-chat-message-input-renderer #send-button')
    );
  }

  function readInput(el) {
    return normalize((el && (el.innerText || el.textContent)) || '');
  }

  /**
   * Text einsetzen. Der Paste-Weg ist der zuverlässigste: YouTube verarbeitet das
   * Ereignis mit seinem eigenen Input-Handler, wodurch Polymer seinen Model-Wert –
   * und damit den Senden-Button – aktualisiert. execCommand/textContent allein
   * ändern nur das DOM, der Button bleibt dann auf dem alten Stand.
   */
  function injectViaPaste(el, text) {
    try {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      el.focus();
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
      );
      return true;
    } catch (err) {
      return false;
    }
  }

  function injectViaCommand(el, text) {
    try {
      selectAllContents(el);
      return document.execCommand('insertText', false, text);
    } catch (err) {
      return false;
    }
  }

  function selectAllContents(el) {
    try {
      el.focus();
      const selection = window.getSelection();
      if (!selection) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (err) {
      /* ignore */
    }
  }

  /** Feld leeren – bevorzugt über die Eingabe-Pipeline, damit YouTube den Model-Wert mitzieht. */
  function clearInput(el) {
    selectAllContents(el);
    try {
      document.execCommand('delete');
    } catch (err) {
      /* ignore */
    }
    if (readInput(el)) {
      el.textContent = '';
      try {
        el.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward', data: null })
        );
      } catch (err) {
        /* ignore */
      }
    }
  }

  function injectViaDom(el, text) {
    el.textContent = text;
    try {
      el.dispatchEvent(
        new InputEvent('input', { bubbles: true, cancelable: false, inputType: 'insertText', data: text })
      );
    } catch (err) {
      /* ignore */
    }
    return readInput(el) === normalize(text);
  }

  async function setInputText(el, text, restoreText) {
    const want = normalize(text);
    if (readInput(el) === want) return true;

    const restore = typeof restoreText === 'string' ? restoreText : readInput(el);

    // 1) Feld leeren und über ein Paste-Ereignis einsetzen: YouTubes eigener Handler
    //    übernimmt den Text und aktualisiert damit auch den Senden-Button.
    clearInput(el);
    injectViaPaste(el, text);
    await sleep(160);
    if (readInput(el) === want) return true;

    // 2) Klassischer Weg über die Eingabe-Pipeline
    injectViaCommand(el, text);
    await sleep(60);
    if (readInput(el) === want) return true;

    // 3) Notnagel: DOM setzen (Senden klappt dann evtl. erst nach erneutem Tippen)
    if (injectViaDom(el, text)) return true;

    // Nichts hat gegriffen: den ursprünglichen Text zurückholen, damit nichts verloren geht.
    injectViaDom(el, restore);
    return false;
  }

  /** true/false, oder null wenn kein Senden-Button gefunden wurde. */
  function sendButtonReady() {
    const button = findSendButton();
    if (!button) return null;
    if (button.disabled) return false;
    if (button.getAttribute && button.getAttribute('aria-disabled') === 'true') return false;
    return true;
  }

  function pressEnter(el) {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(
        new KeyboardEvent(type, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
          composed: true
        })
      );
    }
  }

  /**
   * Klickt den Senden-Button (nur wenn aktiv) und prüft, ob das Feld geleert wurde.
   * Ab dem dritten Versuch zusätzlich echtes Enter als Rückfallebene.
   */
  async function sendComposer(el) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (sendButtonReady() !== false) {
        const button = findSendButton();
        if (button) {
          try {
            button.click();
          } catch (err) {
            /* ignore */
          }
        }
      }
      await sleep(320);
      if (!readInput(el)) return true;

      if (attempt === 2) {
        syntheticEnter = true;
        try {
          pressEnter(el);
        } finally {
          setTimeout(() => {
            syntheticEnter = false;
          }, 0);
        }
      }
    }
    return !readInput(el);
  }

  function onComposerKeydown(event) {
    if (!settings || !settings.outgoingEnabled) return;
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.isComposing || event.keyCode === 229) return;

    if (syntheticEnter) {
      syntheticEnter = false;
      return;
    }

    const composer = findComposer();
    if (!composer || !composer.contains(event.target)) return;

    const input = findInputField();
    if (!input) return;

    const text = readInput(input);
    if (!text) return;
    if (text === lastOutgoing) return; // bereits übersetzt -> normal senden
    if (outboundBusy) return;

    event.preventDefault();
    event.stopPropagation();
    translateAndSend(input, text);
  }

  async function translateAndSend(input, text) {
    outboundBusy = true;
    showBadge(t('badge.translating'));

    try {
      const targetLang = settings.outgoingTargetLang || 'en';
      const res = await bg({ type: 'ytlt:translate', from: 'auto', to: targetLang, texts: [text] });
      const translated = res && Array.isArray(res.translations) ? res.translations[0] : null;

      if (typeof translated !== 'string' || !translated.trim()) {
        lastOutgoing = text;
        showBadge(t('badge.translateFailed'));
        return;
      }

      const value = normalize(translated);
      const written = await setInputText(input, value, text);
      if (!written) {
        showBadge(t('badge.inputRejected'));
        setTimeout(hideBadge, 6000);
        return;
      }
      lastOutgoing = value;

      if (!settings.autoSend) {
        showBadge(t('badge.enterSends'));
        setTimeout(hideBadge, 4000);
        return;
      }

      if (await sendComposer(input)) {
        lastOutgoing = '';
        showBadge(t('badge.sent', [ytltLangName(targetLang)]));
        setTimeout(hideBadge, 1500);
      } else {
        showBadge(t('badge.sendFailed'));
        setTimeout(hideBadge, 6000);
      }
    } catch (err) {
      showBadge(t('badge.unreachable'));
      setTimeout(hideBadge, 6000);
    } finally {
      outboundBusy = false;
    }
  }

  /* ================================================================== */
  /* Toast / Schnellzugriff                                              */
  /* ================================================================== */

  let badgeEl = null;
  let badgeTimer = null;

  function showBadge(message) {
    if (!document.body) return;
    if (!badgeEl || !badgeEl.isConnected) {
      badgeEl = document.createElement('div');
      badgeEl.className = 'ytlt-badge';
      document.body.appendChild(badgeEl);
    }
    badgeEl.textContent = message;
    badgeEl.classList.remove('ytlt-hidden');
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(hideBadge, 4000);
  }

  function hideBadge() {
    if (badgeEl) badgeEl.classList.add('ytlt-hidden');
  }

  let pillEl = null;

  function ensurePill() {
    if (!settings) return;
    if (pillEl && pillEl.isConnected) {
      positionPill();
      updatePill();
      return;
    }

    const pill = document.createElement('div');
    pill.className = 'ytlt-pill';

    const chatBtn = document.createElement('button');
    chatBtn.type = 'button';
    chatBtn.dataset.act = 'chat';

    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.dataset.act = 'out';

    pill.appendChild(chatBtn);
    pill.appendChild(outBtn);

    pill.addEventListener(
      'click',
      (event) => {
        const act = event.target && event.target.dataset ? event.target.dataset.act : null;
        if (!act) return;
        event.preventDefault();
        event.stopPropagation();
        if (act === 'chat') patchSettings({ incomingEnabled: !settings.incomingEnabled });
        if (act === 'out') patchSettings({ outgoingEnabled: !settings.outgoingEnabled });
      },
      true
    );

    // Bevorzugt in die Chat-Kopfzeile: dort verdeckt sie weder Eingabefeld noch Chat.
    const header =
      document.querySelector('yt-live-chat-header-renderer #buttons') ||
      document.querySelector('yt-live-chat-header-renderer');
    if (header) {
      pill.classList.add('ytlt-pill-inline');
      header.insertBefore(pill, header.firstChild);
    } else if (document.body) {
      document.body.appendChild(pill);
    } else {
      return;
    }

    pillEl = pill;
    positionPill();
    updatePill();
  }

  /** Nur für die schwebende Variante: knapp über dem Eingabefeld halten. */
  function positionPill() {
    if (!pillEl || !pillEl.isConnected) return;
    if (pillEl.classList.contains('ytlt-pill-inline')) return;

    const composer = findComposer();
    if (!composer) return;
    const rect = composer.getBoundingClientRect();
    if (!rect.height) return;

    pillEl.style.bottom = Math.max(8, Math.round(window.innerHeight - rect.top + 8)) + 'px';

    const chat = document.querySelector('yt-live-chat-app') || document.querySelector('#chat');
    const chatRect = chat ? chat.getBoundingClientRect() : null;
    if (chatRect && chatRect.width) {
      pillEl.style.left = Math.round(Math.max(8, chatRect.left + 8)) + 'px';
    }
  }

  function updatePill() {
    if (!pillEl || !settings) return;
    const chatBtn = pillEl.querySelector('[data-act="chat"]');
    const outBtn = pillEl.querySelector('[data-act="out"]');
    const target = ytltLangName(settings.outgoingTargetLang);
    if (chatBtn) {
      chatBtn.textContent = '🌐 ' + (settings.incomingEnabled ? t('pill.on') : t('pill.off'));
      chatBtn.title = settings.incomingEnabled ? t('pill.chatTitleOn') : t('pill.chatTitleOff');
      chatBtn.dataset.on = settings.incomingEnabled ? '1' : '0';
    }
    if (outBtn) {
      outBtn.textContent = '⇄ ' + (settings.outgoingEnabled ? t('pill.on') : t('pill.off'));
      outBtn.title = settings.outgoingEnabled
        ? t('pill.outTitleOn', [target])
        : t('pill.outTitleOff', [target]);
      outBtn.dataset.on = settings.outgoingEnabled ? '1' : '0';
    }
  }

  async function patchSettings(partial) {
    settings = Object.assign({}, settings, partial);
    updatePill();
    applySettingsState();
    try {
      await browser.storage.local.set({ settings });
    } catch (err) {
      /* ignore */
    }
  }

  /* ================================================================== */
  /* Untertitel-Overlay                                                  */
  /* ================================================================== */

  const history = new YTLTSubtitleHistory(5);

  const overlay = {
    root: null,
    list: null,
    status: null,
    bar: null,
    resizer: null,
    hideTimer: null,
    statusTimer: null,
    partialTimer: null,
    saveTimer: null,
    drag: null,
    lastRect: null,
    handlersAttached: false,
    token: 0
  };

  function ensureOverlay() {
    if (overlay.root && overlay.root.isConnected) return overlay.root;

    const root = document.createElement('div');
    root.id = 'ytlt-subs';
    root.className = 'ytlt-subs ytlt-hidden';

    const status = document.createElement('div');
    status.className = 'ytlt-sub-status';
    status.style.display = 'none';

    const bar = document.createElement('div');
    bar.className = 'ytlt-window-bar';
    bar.title = t('window.dragHint');

    const grip = document.createElement('span');
    grip.className = 'ytlt-window-grip';
    grip.textContent = '⠿';

    const label = document.createElement('span');
    label.className = 'ytlt-window-label';
    label.textContent = t('window.label');

    bar.appendChild(grip);
    bar.appendChild(label);

    const list = document.createElement('div');
    list.className = 'ytlt-subs-list';

    const resizer = document.createElement('div');
    resizer.className = 'ytlt-window-resize';

    root.appendChild(status);
    root.appendChild(bar);
    root.appendChild(list);
    root.appendChild(resizer);
    (document.body || document.documentElement).appendChild(root);

    overlay.root = root;
    overlay.status = status;
    overlay.bar = bar;
    overlay.list = list;
    overlay.resizer = resizer;

    attachWindowHandlers();
    updateOverlayStyle();
    return root;
  }

  function historyLimit() {
    const value = Number(settings && settings.sttHistory);
    return Number.isFinite(value) && value > 0 ? Math.min(12, Math.round(value)) : 5;
  }

  function autoHideMs() {
    const seconds = Number(settings && settings.sttAutoHideSec);
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    return Math.min(120, seconds) * 1000;
  }

  function updateOverlayStyle() {
    if (!overlay.root || !settings) return;
    const size = Math.max(12, Math.min(64, Number(settings.sttFontSize) || 22));
    overlay.root.style.setProperty('--ytlt-sub-size', size + 'px');
    overlay.root.classList.toggle('ytlt-pos-top', settings.sttPosition === 'top');
    applyLayout();
    history.setLimit(historyLimit());
    renderHistory();
  }

  /* --- Schwebendes Fenster -------------------------------------------- */

  function viewportSize() {
    return {
      width: window.innerWidth || 1280,
      height: window.innerHeight || 720
    };
  }

  function isWindowLayout() {
    return !!settings && settings.sttLayout === 'window';
  }

  function currentRect() {
    return YTLTFloatingWindow.normalizeRect(settings && settings.sttWindow, viewportSize());
  }

  function applyRect(rect) {
    if (!overlay.root) return;
    overlay.root.style.left = rect.x + 'px';
    overlay.root.style.top = rect.y + 'px';
    overlay.root.style.width = rect.w + 'px';
    overlay.root.style.height = rect.h + 'px';
  }

  function applyLayout() {
    if (!overlay.root || !settings) return;
    const windowMode = isWindowLayout();
    overlay.root.classList.toggle('ytlt-mode-window', windowMode);
    overlay.root.classList.toggle('ytlt-mode-banner', !windowMode);
    if (windowMode) {
      applyRect(currentRect());
    } else {
      overlay.root.style.left = '';
      overlay.root.style.top = '';
      overlay.root.style.width = '';
      overlay.root.style.height = '';
    }
  }

  function persistWindowRect(rect) {
    if (!settings) return;
    settings.sttWindow = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    clearTimeout(overlay.saveTimer);
    overlay.saveTimer = setTimeout(() => {
      browser.storage.local.set({ settings }).catch(() => {});
    }, 250);
  }

  function startInteraction(kind, event) {
    if (!overlay.root || !isWindowLayout()) return;
    overlay.drag = {
      kind,
      start: currentRect(),
      startPointer: { x: event.clientX, y: event.clientY }
    };
    touchOverlay();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (err) {
      /* ältere Browser */
    }
    event.preventDefault();
  }

  function moveInteraction(event) {
    const drag = overlay.drag;
    if (!drag || !overlay.root) return;
    const pointer = { x: event.clientX, y: event.clientY };
    const rect =
      drag.kind === 'resize'
        ? YTLTFloatingWindow.computeResize(drag.start, drag.startPointer, pointer, viewportSize())
        : YTLTFloatingWindow.computeDrag(drag.start, drag.startPointer, pointer, viewportSize());
    overlay.lastRect = rect;
    applyRect(rect);
    event.preventDefault();
  }

  function endInteraction() {
    if (!overlay.drag) return;
    overlay.drag = null;
    if (overlay.lastRect) persistWindowRect(overlay.lastRect);
    overlay.lastRect = null;
  }

  function resetWindowRect() {
    if (!settings) return;
    settings.sttWindow = null;
    applyRect(YTLTFloatingWindow.defaultRect(viewportSize()));
    clearTimeout(overlay.saveTimer);
    browser.storage.local.set({ settings }).catch(() => {});
  }

  function handleViewportResize() {
    if (!overlay.root || !isWindowLayout()) return;
    const rect = currentRect();
    applyRect(rect);
    persistWindowRect(rect);
  }

  function attachWindowHandlers() {
    if (overlay.handlersAttached) return;
    overlay.handlersAttached = true;
    if (overlay.bar) {
      overlay.bar.addEventListener('pointerdown', (event) => startInteraction('drag', event));
      overlay.bar.addEventListener('dblclick', resetWindowRect);
    }
    if (overlay.resizer) {
      overlay.resizer.addEventListener('pointerdown', (event) => startInteraction('resize', event));
    }
    window.addEventListener('pointermove', moveInteraction);
    window.addEventListener('pointerup', endInteraction);
    window.addEventListener('pointercancel', endInteraction);
    window.addEventListener('resize', handleViewportResize);
  }

  /** Overlay einblenden und den Ausblende-Timer neu starten. */
  function touchOverlay() {
    const root = ensureOverlay();
    root.classList.remove('ytlt-hidden');
    clearTimeout(overlay.hideTimer);
    const delay = autoHideMs();
    if (!delay) return;
    overlay.hideTimer = setTimeout(() => {
      if (overlay.root) overlay.root.classList.add('ytlt-hidden');
    }, delay);
  }

  /** Zeichnet den Verlauf neu; die neueste Zeile steht unten und ist am kräftigsten. */
  function renderHistory() {
    if (!settings || !overlay.list) return;
    YTLTSubtitleView.renderRows(document, overlay.list, history.rows, {
      showOriginal: !!settings.sttShowOriginal,
      speakerColors: Array.isArray(settings.sttSpeakerColors) ? settings.sttSpeakerColors : []
    });
  }

  /** Statuszeile (z. B. geladenes STT-Backend) – gehört nicht zum Verlauf. */
  function showSubtitleStatus(text) {
    const root = ensureOverlay();
    root.classList.remove('ytlt-hidden');
    overlay.status.textContent = text || '';
    overlay.status.style.display = text ? '' : 'none';
    clearTimeout(overlay.statusTimer);
    overlay.statusTimer = setTimeout(() => {
      if (!overlay.status) return;
      overlay.status.textContent = '';
      overlay.status.style.display = 'none';
    }, 8000);
    clearTimeout(overlay.hideTimer);
    overlay.hideTimer = setTimeout(() => {
      if (overlay.root) overlay.root.classList.add('ytlt-hidden');
    }, Math.max(autoHideMs(), 8000));
  }

  const HALLUCINATION_PATTERNS = [
    /^(vielen dank|danke) (für|fürs) (das )?(zuschauen|zusehen)/i,
    /^thanks? (you )?for watching/i,
    /^(untertitel|subtitles?)( der| von| by)?/i,
    /amara\.org/i,
    /^(musik|music|applaus|applause|beifall|gelächter|laughter)$/i,
    /^(♪+|\.+)$/
  ];

  function isHallucination(text) {
    const clean = text.replace(/[\[\(]([^\]\)]*)[\]\)]/g, '$1').trim();
    if (clean.length < 2) return true;
    return HALLUCINATION_PATTERNS.some((re) => re.test(clean));
  }

  function handleSegment(segment) {
    if (!settings || !settings.sttEnabled) return;

    const text = normalize(segment.text);
    if (!text || isHallucination(text)) return;

    const isPartial = segment.kind === 'partial';
    const rowId = history.upsert(text, isPartial, segment.speaker);
    touchOverlay();
    renderHistory();

    if (!settings.sttTranslate) {
      history.setTranslation(rowId, text, text);
      renderHistory();
      return;
    }

    if (isPartial) {
      if (!settings.sttTranslatePartials) return;
      clearTimeout(overlay.partialTimer);
      overlay.partialTimer = setTimeout(() => translateRow(rowId, text, false), 380);
      return;
    }

    clearTimeout(overlay.partialTimer);
    translateRow(rowId, text, true);
  }

  async function translateRow(rowId, text, isFinal) {
    if (!settings) return;
    if (!history.needsTranslation(rowId, text)) return;

    const token = (overlay.token += 1);
    const res = await bg({
      type: 'ytlt:translate',
      from: settings.sttSourceLang || 'auto',
      to: settings.chatTargetLang || 'de',
      texts: [text]
    });

    // Ein verspätetes Zwischenergebnis darf die neuere Zeile nicht überschreiben.
    if (!isFinal && token !== overlay.token) return;

    const value = res && Array.isArray(res.translations) ? res.translations[0] : null;
    if (typeof value !== 'string' || !value.trim()) return;
    if (!history.setTranslation(rowId, normalize(value), text)) return;
    touchOverlay();
    renderHistory();
  }

  /* ================================================================== */
  /* Audio-Aufnahme (nur oberstes Frame)                                 */
  /* ================================================================== */

  const audio = {
    ctx: null,
    source: null,
    proc: null,
    gain: null,
    port: null,
    video: null,
    running: false,
    starting: false,
    failingUntil: 0,
    readyAt: 0,
    segments: 0,
    silentWarned: false
  };

  function findVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  function downsampleTo16k(input, inputRate) {
    if (inputRate === 16000) {
      const out = new Int16Array(input.length);
      for (let i = 0; i < input.length; i += 1) {
        out[i] = Math.max(-1, Math.min(1, input[i])) * 0x7fff;
      }
      return out;
    }
    const ratio = inputRate / 16000;
    const outLength = Math.max(1, Math.floor(input.length / ratio));
    const out = new Int16Array(outLength);
    for (let i = 0; i < outLength; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(Math.floor((i + 1) * ratio), input.length);
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j += 1) {
        sum += input[j];
        count += 1;
      }
      const value = count ? sum / count : input[start] || 0;
      out[i] = Math.max(-1, Math.min(1, value)) * 0x7fff;
    }
    return out;
  }

  function onAudioProcess(event) {
    const port = audio.port;
    if (!port || !settings || !settings.sttEnabled) return;
    const channel = event.inputBuffer.getChannelData(0);
    const pcm = downsampleTo16k(channel, audio.ctx ? audio.ctx.sampleRate : 48000);
    if (!pcm.length) return;
    try {
      port.postMessage({ type: 'pcm', buffer: pcm.buffer });
    } catch (err) {
      /* Port geschlossen */
    }
  }

  function onPortMessage(message) {
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'ytlt:stt') {
      audio.segments += 1;
      handleSegment(message);
      return;
    }

    if (message.type === 'ytlt:stt-status') {
      if (message.state === 'ready') {
        const label = [message.backend, message.model].filter(Boolean).join(' · ');
        audio.readyAt = Date.now();
        const ready = label ? t('stt.readyWith', [label]) : t('stt.ready');
        showSubtitleStatus(ready + (message.streaming ? t('stt.streaming') : ''));
      } else if (message.state === 'error') {
        showSubtitleStatus(message.message || t('stt.error'));
      } else if (message.state === 'closed') {
        audio.running = false;
        // Kurz warten, damit ein toter Server nicht im Sekundentakt angefunkt wird.
        audio.failingUntil = Date.now() + 3000;
      }
    }
  }

  function pauseAudio() {
    if (audio.proc) {
      try {
        audio.proc.onaudioprocess = null;
      } catch (err) {
        /* ignore */
      }
      try {
        audio.proc.disconnect();
      } catch (err) {
        /* ignore */
      }
      audio.proc = null;
    }
    if (audio.gain) {
      try {
        audio.gain.disconnect();
      } catch (err) {
        /* ignore */
      }
      audio.gain = null;
    }
    if (audio.port) {
      try {
        audio.port.disconnect();
      } catch (err) {
        /* ignore */
      }
      audio.port = null;
    }
    audio.running = false;
  }

  function destroyAudio() {
    pauseAudio();
    if (audio.ctx) {
      try {
        audio.ctx.close();
      } catch (err) {
        /* ignore */
      }
    }
    audio.ctx = null;
    audio.source = null;
    audio.video = null;
  }

  async function startAudio() {
    const video = findVideo();
    if (!video) return;

    audio.starting = true;
    try {
      // Wurde das <video>-Element ausgetauscht (SPA-Navigation), alte Kette verwerfen.
      if (audio.ctx && audio.video !== video) destroyAudio();

      if (!audio.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) throw new Error('Web Audio API nicht verfügbar');
        audio.ctx = new Ctor();
        audio.source = audio.ctx.createMediaElementSource(video);
        // Wiedergabe unverändert lassen
        audio.source.connect(audio.ctx.destination);
        audio.video = video;
      }

      if (audio.ctx.state === 'suspended') {
        try {
          await audio.ctx.resume();
        } catch (err) {
          /* ignore */
        }
      }

      const processor = audio.ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = audio.ctx.createGain();
      silentGain.gain.value = 0;

      audio.source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audio.ctx.destination);
      processor.onaudioprocess = onAudioProcess;

      audio.proc = processor;
      audio.gain = silentGain;

      const port = browser.runtime.connect({ name: 'ytlt:audio' });
      port.onMessage.addListener(onPortMessage);
      port.onDisconnect.addListener(() => {
        audio.port = null;
        audio.running = false;
      });
      port.postMessage({
        type: 'open',
        language: settings.sttSourceLang === 'auto' ? '' : settings.sttSourceLang
      });

      audio.port = port;
      audio.running = true;
      audio.readyAt = 0;
      audio.segments = 0;
      audio.silentWarned = false;
      showSubtitleStatus(t('stt.connecting'));
    } catch (err) {
      pauseAudio();
      audio.failingUntil = Date.now() + 15000;
      showSubtitleStatus(t('stt.unavailable', [(err && err.message) || err]));
    } finally {
      audio.starting = false;
    }
  }

  function ensureAudio() {
    if (!isTopFrame || !settings) return;
    if (!settings.sttEnabled) {
      if (audio.running) pauseAudio();
      if (overlay.root) overlay.root.classList.add('ytlt-hidden');
      return;
    }
    if (audio.running || audio.starting) {
      // Verbunden, aber seit 12 s kein einziges Segment: meist liefert der Player
      // kein abgreifbares Audio (Werbung, Pause, stummes Video).
      if (
        audio.readyAt &&
        !audio.silentWarned &&
        audio.segments === 0 &&
        Date.now() - audio.readyAt > 12000
      ) {
        audio.silentWarned = true;
        showSubtitleStatus(t('stt.noAudio'));
      }
      return;
    }
    if (Date.now() < audio.failingUntil) return;
    if (!findVideo()) return;
    startAudio();
  }

  /* ================================================================== */
  /* Lifecycle                                                           */
  /* ================================================================== */

  function tick() {
    try {
      ensureChatObserver();
      if (chatRootEl) {
        ensurePill();
        if (Date.now() - lastScanAt > 1200) scheduleScan();
      }
      // Merker zurücksetzen, sobald das Eingabefeld geleert wurde (Nachricht gesendet).
      if (lastOutgoing) {
        const input = findInputField();
        if (!input || readInput(input) !== lastOutgoing) lastOutgoing = '';
      }
    } catch (err) {
      /* ignore */
    }

    if (isTopFrame) {
      try {
        ensureAudio();
      } catch (err) {
        /* ignore */
      }
    }
  }

  function applySettingsState() {
    updatePill();
    if (!settings.incomingEnabled) stripTranslations();
    if (isTopFrame) {
      if (overlay.bar) {
        overlay.bar.title = t('window.dragHint');
        const windowLabel = overlay.bar.querySelector('.ytlt-window-label');
        if (windowLabel) windowLabel.textContent = t('window.label');
      }
      updateOverlayStyle();
      if (!settings.sttEnabled) {
        pauseAudio();
        clearTimeout(overlay.partialTimer);
        history.reset();
        renderHistory();
        if (overlay.status) {
          overlay.status.textContent = '';
          overlay.status.style.display = 'none';
        }
        if (overlay.root) overlay.root.classList.add('ytlt-hidden');
      }
    }
  }

  async function loadSettings() {
    const res = await bg({ type: 'ytlt:get-settings' });
    if (res && res.ok && res.settings) {
      settings = res.settings;
      return true;
    }
    return false;
  }

  async function boot() {
    if (!(await loadSettings())) settings = Object.assign({}, FALLBACK_SETTINGS);

    applyLocale();
    applySettingsState();

    document.addEventListener('keydown', onComposerKeydown, true);

    // Untertitel im Vollbild mitwandern lassen
    document.addEventListener('fullscreenchange', () => {
      if (!overlay.root) return;
      const host = document.fullscreenElement || document.body;
      if (host && overlay.root.parentElement !== host) host.appendChild(overlay.root);
    });

    window.addEventListener(
      'yt-navigate-finish',
      () => {
        setTimeout(tick, 400);
      },
      true
    );

    browser.storage.onChanged.addListener(async (changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      await loadSettings();
      applyLocale();
      applySettingsState();
    });

    setInterval(tick, 1000);
    tick();
  }

  boot();
})();
