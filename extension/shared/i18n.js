/*
 * Mehrsprachige Oberfläche für Erweiterung (Popup, Einstellungen, Hinweise im Chat).
 *
 * Wird in Hintergrundskript, Content-Script und den UI-Seiten geladen.
 * Die Sprache kommt aus settings.uiLanguage ('auto' = Browsersprache) und kann
 * jederzeit umgeschaltet werden. Fehlende Schlüssel fallen auf Englisch zurück.
 */
(function (root) {
  'use strict';

  var LOCALES = ['de', 'en', 'es', 'fr', 'pt-BR', 'ru', 'ja', 'ko', 'zh-CN'];

  var NATIVE = {
    de: 'Deutsch',
    en: 'English',
    es: 'Español',
    fr: 'Français',
    'pt-BR': 'Português (Brasil)',
    ru: 'Русский',
    ja: '日本語',
    ko: '한국어',
    'zh-CN': '简体中文'
  };

  var MESSAGES = {
    de: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Einstellungen',

      'popup.chat': 'Chat übersetzen',
      'popup.chatDesc': 'Eingehende Nachrichten',
      'popup.outgoing': 'Eingaben übersetzen',
      'popup.outgoingDesc': 'Vor dem Senden umwandeln',
      'popup.stt': 'Live-Untertitel',
      'popup.sttDesc': 'Stream-Audio → Text → Übersetzung',
      'popup.myLanguage': 'Meine Sprache',
      'popup.chatLanguage': 'Chat-Sprache',
      'popup.test': 'Testen',
      'popup.settings': 'Einstellungen',
      'popup.ready': 'bereit',
      'popup.saved': 'gespeichert',
      'popup.error': 'Fehler: {0}',
      'popup.testing': 'teste …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'kein Modell',

      'provider.ollama': 'Ollama',
      'provider.openai': 'OpenAI-kompatibel',
      'provider.nmt': 'NMT-Server',

      'options.heroText': 'Vollständig lokal: Chat-Übersetzung, eigene Nachrichten und optionale Echtzeit-Untertitel.',

      'section.ui': 'Oberfläche & Sprache',
      'section.model': 'Lokales Modell',
      'section.incoming': 'Chat-Übersetzung (eingehend)',
      'section.outgoing': 'Eigene Nachrichten (ausgehend)',
      'section.stt': 'Live-Untertitel (Speech-to-Text)',

      'label.uiLanguage': 'Sprache der Oberfläche',
      'option.uiAuto': 'Automatisch ({0})',
      'hint.uiLanguage': 'Gilt für Popup, Einstellungen und Hinweise im Chat. „Automatisch" folgt der Browsersprache.',

      'label.provider': 'Schnittstelle',
      'hint.provider': 'Alle Varianten laufen ausschließlich auf deinem Rechner bzw. Netzwerk.',
      'label.baseUrl': 'Basis-URL',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> bzw. <code>:8766</code>',
      'label.model': 'Modell',
      'models.load': 'Modelle laden',
      'label.apiKey': 'API-Key (optional)',
      'placeholder.apiKey': 'nur bei OpenAI-kompatiblen Servern mit Auth',
      'label.keepAlive': 'Modell im RAM halten',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> oder <code>-1</code> (dauerhaft).',
      'label.timeout': 'Zeitlimit pro Anfrage (ms)',

      'label.chatSourceLang': 'Sprache im Stream',
      'hint.chatSourceLang': '„Automatisch" erkennt die Sprache pro Nachricht.',
      'label.chatTargetLang': 'Zielsprache für mich',
      'label.incomingDisplay': 'Darstellung',
      'option.displayBelow': 'Übersetzung unter dem Original',
      'option.displayReplace': 'Nur Übersetzung anzeigen',
      'switch.incomingTitle': 'Chat automatisch übersetzen',
      'switch.incomingDesc': 'Neue Nachrichten im Live-Chat werden laufend übersetzt.',

      'label.outgoingTargetLang': 'Zielsprache im Chat',
      'hint.outgoingTargetLang': 'Dein Text wird vor dem Senden in diese Sprache übersetzt.',
      'switch.outgoingTitle': 'Eingaben automatisch übersetzen',
      'switch.outgoingDesc': 'Enter im Chat-Feld übersetzt zuerst und sendet danach.',
      'switch.autoSendTitle': 'Nach der Übersetzung direkt senden',
      'switch.autoSendDesc': 'Aus: Der übersetzte Text bleibt zum Prüfen im Eingabefeld.',

      'label.sttUrl': 'STT-Server-URL',
      'hint.sttUrl': 'Lokaler Server aus <code>server/stt_server.py</code>. Das Backend (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) wird beim Start des Servers mit <code>--backend</code> gewählt; die Untertitel zeigen es beim Verbinden an. Audio läuft über HTTP – eine <code>ws://</code>-Adresse wird automatisch auf denselben Host/Port abgebildet.',
      'label.sttSourceLang': 'Gesprochene Sprache',
      'label.sttLayout': 'Darstellung',
      'option.layoutWindow': 'Schwebendes Fenster (frei verschiebbar)',
      'option.layoutBanner': 'Banner über dem Player',
      'hint.sttLayout': 'Im Fenster: am Kopf ziehen zum Verschieben, unten rechts skalieren, Doppelklick auf den Kopf setzt die Position zurück.',
      'label.sttPosition': 'Banner-Position',
      'option.bottom': 'Unten',
      'option.top': 'Oben',
      'label.window': 'Fenster',
      'button.resetWindow': 'Position zurücksetzen',
      'hint.window': 'Größe und Position werden gespeichert und gelten für alle Streams.',
      'label.fontSize': 'Schriftgröße',
      'label.history': 'Verlauf (Zeilen)',
      'option.history1': '1 – nur die aktuelle Zeile',
      'hint.history': 'Ältere Sätze bleiben stehen und werden blasser, damit du mitlesen kannst.',
      'label.autoHide': 'Ausblenden nach (Sekunden)',
      'hint.autoHide': '0 = nie ausblenden. Gilt, solange keine neuen Untertitel kommen.',
      'switch.sttEnabledTitle': 'Untertitel aktivieren',
      'switch.sttEnabledDesc': 'Stream-Audio wird lokal transkribiert und übersetzt.',
      'switch.sttTranslateTitle': 'Transkript übersetzen',
      'switch.sttTranslateDesc': 'Aus: Es wird nur der Originaltext eingeblendet.',
      'switch.sttPartialsTitle': 'Zwischenergebnisse übersetzen',
      'switch.sttPartialsDesc': 'Schnellere Einblendung, dafür mehr Modellaufrufe.',
      'switch.sttOriginalTitle': 'Originaltext mitschreiben',
      'switch.sttOriginalDesc': 'Zweite, kleinere Zeile unter der Übersetzung.',

      'button.save': 'Speichern',
      'button.test': 'Verbindung testen',
      'button.clearCache': 'Cache leeren',

      'status.ready': 'bereit',
      'status.missingBaseUrl': 'Basis-URL fehlt',
      'status.missingModel': 'Modell fehlt',
      'status.permissionDenied': 'Berechtigung für {0} verweigert',
      'status.saved': 'Gespeichert · {0}',
      'status.saveFailed': 'Speichern fehlgeschlagen: {0}',
      'status.testing': 'Teste Verbindung …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'Fehler: {0}',
      'status.loadingModels': 'Lade Modelle …',
      'status.modelsFailed': 'Modelle nicht abrufbar: {0}',
      'status.modelsFound': '{0} Modell(e) gefunden',
      'status.cacheCleared': 'Übersetzungs-Cache geleert',
      'status.windowReset': 'Fensterposition zurückgesetzt',
      'status.windowResetFailed': 'Zurücksetzen fehlgeschlagen: {0}',
      'status.nmtHint': 'NMT: server/mt_server.py starten (Port 8766), Quellsprache am besten fest einstellen',
      'status.uiLanguageChanged': 'Sprache geändert – Einstellungen gespeichert',

      'result.input': 'Eingabe:',
      'result.translation': 'Übersetzung:',
      'result.duration': 'Dauer:',

      'badge.translating': 'Übersetze …',
      'badge.translateFailed': 'Übersetzung fehlgeschlagen – Enter sendet das Original',
      'badge.inputRejected': 'Eingabefeld übernahm den Text nicht – Original ist wieder drin',
      'badge.enterSends': 'Enter sendet die Übersetzung',
      'badge.sent': 'gesendet → {0}',
      'badge.sendFailed': 'Senden fehlgeschlagen – Übersetzung steht im Feld, Enter sendet sie',
      'badge.unreachable': 'Übersetzung nicht erreichbar – Enter sendet das Original',
      'chat.error': '⚠ Übersetzung fehlgeschlagen',

      'pill.on': 'AN',
      'pill.off': 'AUS',
      'pill.chatTitleOn': 'Chat-Übersetzung ausschalten',
      'pill.chatTitleOff': 'Chat-Übersetzung einschalten',
      'pill.outTitleOn': 'Eingaben übersetzen ausschalten → {0}',
      'pill.outTitleOff': 'Eingaben übersetzen einschalten → {0}',

      'window.dragHint': 'Ziehen zum Verschieben, Doppelklick setzt die Position zurück',
      'window.label': 'Untertitel',

      'stt.connecting': 'Verbinde mit lokalem STT-Server …',
      'stt.unavailable': 'STT nicht verfügbar: {0}',
      'stt.ready': 'STT bereit',
      'stt.readyWith': 'STT bereit: {0}',
      'stt.streaming': ' (Streaming)',
      'stt.error': 'STT-Fehler',
      'stt.noAudio': 'STT bereit – aber kein Audio vom Player (läuft der Stream?)',

      'error.noBaseUrl': 'Keine Basis-URL konfiguriert',
      'error.noModel': 'Kein Modell konfiguriert',
      'error.unexpected': 'Unerwartete Antwort des Providers',
      'error.timeout': 'Zeitüberschreitung nach {0}s',
      'error.noResponse': 'Antwort nicht zuordenbar',
      'error.empty': 'Leere Übersetzung',
      'error.translateFailed': 'Übersetzung fehlgeschlagen',
      'error.invalidUrl': 'Ungültige URL',
      'error.audioUpload': 'Audio-Upload fehlgeschlagen ({0})',
      'error.sttUnreachable': 'STT-Server nicht erreichbar ({0})',
      'error.sttNoSession': 'STT-Server lieferte keine Session-ID',
      'error.sttTooOld': 'STT-Server ist zu alt – bitte stt_server.py neu starten ({0})',

      'test.sample': 'Hallo! Wie geht es dir?'
    },

    en: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Settings',

      'popup.chat': 'Translate chat',
      'popup.chatDesc': 'Incoming messages',
      'popup.outgoing': 'Translate my input',
      'popup.outgoingDesc': 'Convert before sending',
      'popup.stt': 'Live subtitles',
      'popup.sttDesc': 'Stream audio → text → translation',
      'popup.myLanguage': 'My language',
      'popup.chatLanguage': 'Chat language',
      'popup.test': 'Test',
      'popup.settings': 'Settings',
      'popup.ready': 'ready',
      'popup.saved': 'saved',
      'popup.error': 'Error: {0}',
      'popup.testing': 'testing …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'no model',

      'provider.ollama': 'Ollama',
      'provider.openai': 'OpenAI-compatible',
      'provider.nmt': 'NMT server',

      'options.heroText': 'Fully local: chat translation, your own messages and optional real-time subtitles.',

      'section.ui': 'Interface & language',
      'section.model': 'Local model',
      'section.incoming': 'Chat translation (incoming)',
      'section.outgoing': 'Your messages (outgoing)',
      'section.stt': 'Live subtitles (speech-to-text)',

      'label.uiLanguage': 'Interface language',
      'option.uiAuto': 'Automatic ({0})',
      'hint.uiLanguage': 'Applies to the popup, settings and in-chat hints. "Automatic" follows your browser language.',

      'label.provider': 'Interface',
      'hint.provider': 'Every option runs only on your own machine or network.',
      'label.baseUrl': 'Base URL',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> or <code>:8766</code>',
      'label.model': 'Model',
      'models.load': 'Load models',
      'label.apiKey': 'API key (optional)',
      'placeholder.apiKey': 'only for OpenAI-compatible servers with auth',
      'label.keepAlive': 'Keep model in RAM',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> or <code>-1</code> (forever).',
      'label.timeout': 'Timeout per request (ms)',

      'label.chatSourceLang': 'Language in the stream',
      'hint.chatSourceLang': '"Automatic" detects the language of each message.',
      'label.chatTargetLang': 'Target language for me',
      'label.incomingDisplay': 'Display',
      'option.displayBelow': 'Translation below the original',
      'option.displayReplace': 'Translation only',
      'switch.incomingTitle': 'Translate chat automatically',
      'switch.incomingDesc': 'New live chat messages are translated continuously.',

      'label.outgoingTargetLang': 'Target language in chat',
      'hint.outgoingTargetLang': 'Your text is translated into this language before sending.',
      'switch.outgoingTitle': 'Translate my input automatically',
      'switch.outgoingDesc': 'Enter in the chat box translates first, then sends.',
      'switch.autoSendTitle': 'Send right after translating',
      'switch.autoSendDesc': 'Off: the translation stays in the input box for review.',

      'label.sttUrl': 'STT server URL',
      'hint.sttUrl': 'Local server from <code>server/stt_server.py</code>. The backend (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) is chosen with <code>--backend</code> when the server starts; the subtitles show it on connect. Audio uses HTTP – a <code>ws://</code> address is mapped to the same host and port automatically.',
      'label.sttSourceLang': 'Spoken language',
      'label.sttLayout': 'Display',
      'option.layoutWindow': 'Floating window (drag anywhere)',
      'option.layoutBanner': 'Banner over the player',
      'hint.sttLayout': 'In the window: drag the header to move, resize at the bottom-right, double-click the header to reset the position.',
      'label.sttPosition': 'Banner position',
      'option.bottom': 'Bottom',
      'option.top': 'Top',
      'label.window': 'Window',
      'button.resetWindow': 'Reset position',
      'hint.window': 'Size and position are saved and apply to every stream.',
      'label.fontSize': 'Font size',
      'label.history': 'History (lines)',
      'option.history1': '1 – current line only',
      'hint.history': 'Older sentences stay visible and fade out, so you can read along.',
      'label.autoHide': 'Hide after (seconds)',
      'hint.autoHide': '0 = never hide. Applies while no new subtitles arrive.',
      'switch.sttEnabledTitle': 'Enable subtitles',
      'switch.sttEnabledDesc': 'Stream audio is transcribed and translated locally.',
      'switch.sttTranslateTitle': 'Translate the transcript',
      'switch.sttTranslateDesc': 'Off: only the original text is shown.',
      'switch.sttPartialsTitle': 'Translate interim results',
      'switch.sttPartialsDesc': 'Faster display, but more model calls.',
      'switch.sttOriginalTitle': 'Show the original text',
      'switch.sttOriginalDesc': 'Second, smaller line below the translation.',

      'button.save': 'Save',
      'button.test': 'Test connection',
      'button.clearCache': 'Clear cache',

      'status.ready': 'ready',
      'status.missingBaseUrl': 'Base URL missing',
      'status.missingModel': 'Model missing',
      'status.permissionDenied': 'Permission for {0} denied',
      'status.saved': 'Saved · {0}',
      'status.saveFailed': 'Saving failed: {0}',
      'status.testing': 'Testing connection …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'Error: {0}',
      'status.loadingModels': 'Loading models …',
      'status.modelsFailed': 'Models unavailable: {0}',
      'status.modelsFound': '{0} model(s) found',
      'status.cacheCleared': 'Translation cache cleared',
      'status.windowReset': 'Window position reset',
      'status.windowResetFailed': 'Reset failed: {0}',
      'status.nmtHint': 'NMT: start server/mt_server.py (port 8766), set the source language explicitly',
      'status.uiLanguageChanged': 'Language changed – settings saved',

      'result.input': 'Input:',
      'result.translation': 'Translation:',
      'result.duration': 'Duration:',

      'badge.translating': 'Translating …',
      'badge.translateFailed': 'Translation failed – Enter sends the original',
      'badge.inputRejected': 'The input box did not accept the text – your original is back',
      'badge.enterSends': 'Enter sends the translation',
      'badge.sent': 'sent → {0}',
      'badge.sendFailed': 'Sending failed – the translation is in the box, Enter sends it',
      'badge.unreachable': 'Translation unreachable – Enter sends the original',
      'chat.error': '⚠ Translation failed',

      'pill.on': 'ON',
      'pill.off': 'OFF',
      'pill.chatTitleOn': 'Turn chat translation off',
      'pill.chatTitleOff': 'Turn chat translation on',
      'pill.outTitleOn': 'Turn input translation off → {0}',
      'pill.outTitleOff': 'Turn input translation on → {0}',

      'window.dragHint': 'Drag to move, double-click to reset the position',
      'window.label': 'Subtitles',

      'stt.connecting': 'Connecting to local STT server …',
      'stt.unavailable': 'STT unavailable: {0}',
      'stt.ready': 'STT ready',
      'stt.readyWith': 'STT ready: {0}',
      'stt.streaming': ' (streaming)',
      'stt.error': 'STT error',
      'stt.noAudio': 'STT ready – but no audio from the player (is the stream running?)',

      'error.noBaseUrl': 'No base URL configured',
      'error.noModel': 'No model configured',
      'error.unexpected': 'Unexpected response from the provider',
      'error.timeout': 'Timed out after {0}s',
      'error.noResponse': 'Response could not be matched',
      'error.empty': 'Empty translation',
      'error.translateFailed': 'Translation failed',
      'error.invalidUrl': 'Invalid URL',
      'error.audioUpload': 'Audio upload failed ({0})',
      'error.sttUnreachable': 'STT server unreachable ({0})',
      'error.sttNoSession': 'STT server returned no session id',
      'error.sttTooOld': 'STT server is too old – please restart stt_server.py ({0})',

      'test.sample': 'Hello! How are you?'
    },

    es: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Ajustes',

      'popup.chat': 'Traducir el chat',
      'popup.chatDesc': 'Mensajes entrantes',
      'popup.outgoing': 'Traducir mi texto',
      'popup.outgoingDesc': 'Convertir antes de enviar',
      'popup.stt': 'Subtítulos en vivo',
      'popup.sttDesc': 'Audio del stream → texto → traducción',
      'popup.myLanguage': 'Mi idioma',
      'popup.chatLanguage': 'Idioma del chat',
      'popup.test': 'Probar',
      'popup.settings': 'Ajustes',
      'popup.ready': 'listo',
      'popup.saved': 'guardado',
      'popup.error': 'Error: {0}',
      'popup.testing': 'probando …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'sin modelo',

      'provider.ollama': 'Ollama',
      'provider.openai': 'Compatible con OpenAI',
      'provider.nmt': 'Servidor NMT',

      'options.heroText': 'Totalmente local: traducción del chat, tus propios mensajes y subtítulos en tiempo real opcionales.',

      'section.ui': 'Interfaz e idioma',
      'section.model': 'Modelo local',
      'section.incoming': 'Traducción del chat (entrante)',
      'section.outgoing': 'Tus mensajes (saliente)',
      'section.stt': 'Subtítulos en vivo (voz a texto)',

      'label.uiLanguage': 'Idioma de la interfaz',
      'option.uiAuto': 'Automático ({0})',
      'hint.uiLanguage': 'Se aplica al panel, a los ajustes y a los avisos del chat. «Automático» sigue el idioma del navegador.',

      'label.provider': 'Conexión',
      'hint.provider': 'Todas las variantes se ejecutan solo en tu equipo o tu red.',
      'label.baseUrl': 'URL base',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> o <code>:8766</code>',
      'label.model': 'Modelo',
      'models.load': 'Cargar modelos',
      'label.apiKey': 'Clave API (opcional)',
      'placeholder.apiKey': 'solo en servidores compatibles con OpenAI con autenticación',
      'label.keepAlive': 'Mantener el modelo en RAM',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> o <code>-1</code> (siempre).',
      'label.timeout': 'Tiempo límite por petición (ms)',

      'label.chatSourceLang': 'Idioma del stream',
      'hint.chatSourceLang': '«Automático» detecta el idioma de cada mensaje.',
      'label.chatTargetLang': 'Idioma de destino para mí',
      'label.incomingDisplay': 'Presentación',
      'option.displayBelow': 'Traducción debajo del original',
      'option.displayReplace': 'Solo la traducción',
      'switch.incomingTitle': 'Traducir el chat automáticamente',
      'switch.incomingDesc': 'Los mensajes nuevos se traducen continuamente.',

      'label.outgoingTargetLang': 'Idioma de destino en el chat',
      'hint.outgoingTargetLang': 'Tu texto se traduce a este idioma antes de enviarlo.',
      'switch.outgoingTitle': 'Traducir mi texto automáticamente',
      'switch.outgoingDesc': 'Enter en el campo del chat traduce primero y luego envía.',
      'switch.autoSendTitle': 'Enviar justo después de traducir',
      'switch.autoSendDesc': 'Desactivado: la traducción permanece en el campo para revisarla.',

      'label.sttUrl': 'URL del servidor STT',
      'hint.sttUrl': 'Servidor local de <code>server/stt_server.py</code>. El backend (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) se elige con <code>--backend</code> al iniciar el servidor; los subtítulos lo muestran al conectar. El audio va por HTTP: una dirección <code>ws://</code> se convierte al mismo host y puerto automáticamente.',
      'label.sttSourceLang': 'Idioma hablado',
      'label.sttLayout': 'Presentación',
      'option.layoutWindow': 'Ventana flotante (arrastra a cualquier sitio)',
      'option.layoutBanner': 'Banner sobre el reproductor',
      'hint.sttLayout': 'En la ventana: arrastra la cabecera para moverla, redimensiona abajo a la derecha; doble clic en la cabecera restablece la posición.',
      'label.sttPosition': 'Posición del banner',
      'option.bottom': 'Abajo',
      'option.top': 'Arriba',
      'label.window': 'Ventana',
      'button.resetWindow': 'Restablecer posición',
      'hint.window': 'El tamaño y la posición se guardan y valen para todos los streams.',
      'label.fontSize': 'Tamaño de letra',
      'label.history': 'Historial (líneas)',
      'option.history1': '1 – solo la línea actual',
      'hint.history': 'Las frases anteriores siguen visibles y se atenúan para que puedas leerlas.',
      'label.autoHide': 'Ocultar tras (segundos)',
      'hint.autoHide': '0 = nunca ocultar. Se aplica mientras no lleguen subtítulos nuevos.',
      'switch.sttEnabledTitle': 'Activar subtítulos',
      'switch.sttEnabledDesc': 'El audio del stream se transcribe y traduce localmente.',
      'switch.sttTranslateTitle': 'Traducir la transcripción',
      'switch.sttTranslateDesc': 'Desactivado: solo se muestra el texto original.',
      'switch.sttPartialsTitle': 'Traducir resultados intermedios',
      'switch.sttPartialsDesc': 'Aparece antes, pero con más llamadas al modelo.',
      'switch.sttOriginalTitle': 'Mostrar el texto original',
      'switch.sttOriginalDesc': 'Segunda línea, más pequeña, bajo la traducción.',

      'button.save': 'Guardar',
      'button.test': 'Probar conexión',
      'button.clearCache': 'Vaciar caché',

      'status.ready': 'listo',
      'status.missingBaseUrl': 'Falta la URL base',
      'status.missingModel': 'Falta el modelo',
      'status.permissionDenied': 'Permiso para {0} denegado',
      'status.saved': 'Guardado · {0}',
      'status.saveFailed': 'Error al guardar: {0}',
      'status.testing': 'Probando conexión …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'Error: {0}',
      'status.loadingModels': 'Cargando modelos …',
      'status.modelsFailed': 'Modelos no disponibles: {0}',
      'status.modelsFound': '{0} modelo(s) encontrados',
      'status.cacheCleared': 'Caché de traducción vaciada',
      'status.windowReset': 'Posición de la ventana restablecida',
      'status.windowResetFailed': 'Error al restablecer: {0}',
      'status.nmtHint': 'NMT: inicia server/mt_server.py (puerto 8766) y fija el idioma de origen',
      'status.uiLanguageChanged': 'Idioma cambiado: ajustes guardados',

      'result.input': 'Entrada:',
      'result.translation': 'Traducción:',
      'result.duration': 'Duración:',

      'badge.translating': 'Traduciendo …',
      'badge.translateFailed': 'Traducción fallida: Enter envía el original',
      'badge.inputRejected': 'El campo no aceptó el texto: tu original está de vuelta',
      'badge.enterSends': 'Enter envía la traducción',
      'badge.sent': 'enviado → {0}',
      'badge.sendFailed': 'Envío fallido: la traducción está en el campo, Enter la envía',
      'badge.unreachable': 'Traducción no disponible: Enter envía el original',
      'chat.error': '⚠ Traducción fallida',

      'pill.on': 'SÍ',
      'pill.off': 'NO',
      'pill.chatTitleOn': 'Desactivar la traducción del chat',
      'pill.chatTitleOff': 'Activar la traducción del chat',
      'pill.outTitleOn': 'Desactivar la traducción de mi texto → {0}',
      'pill.outTitleOff': 'Activar la traducción de mi texto → {0}',

      'window.dragHint': 'Arrastra para mover, doble clic para restablecer',
      'window.label': 'Subtítulos',

      'stt.connecting': 'Conectando con el servidor STT local …',
      'stt.unavailable': 'STT no disponible: {0}',
      'stt.ready': 'STT listo',
      'stt.readyWith': 'STT listo: {0}',
      'stt.streaming': ' (streaming)',
      'stt.error': 'Error de STT',
      'stt.noAudio': 'STT listo, pero sin audio del reproductor (¿está en marcha el stream?)',

      'error.noBaseUrl': 'No hay URL base configurada',
      'error.noModel': 'No hay modelo configurado',
      'error.unexpected': 'Respuesta inesperada del proveedor',
      'error.timeout': 'Tiempo agotado tras {0}s',
      'error.noResponse': 'La respuesta no se pudo asignar',
      'error.empty': 'Traducción vacía',
      'error.translateFailed': 'Traducción fallida',
      'error.invalidUrl': 'URL no válida',
      'error.audioUpload': 'Fallo al subir el audio ({0})',
      'error.sttUnreachable': 'Servidor STT inaccesible ({0})',
      'error.sttNoSession': 'El servidor STT no devolvió ningún id de sesión',
      'error.sttTooOld': 'El servidor STT es demasiado antiguo: reinicia stt_server.py ({0})',

      'test.sample': '¡Hola! ¿Cómo estás?'
    },

    fr: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Réglages',

      'popup.chat': 'Traduire le chat',
      'popup.chatDesc': 'Messages entrants',
      'popup.outgoing': 'Traduire ma saisie',
      'popup.outgoingDesc': 'Convertir avant envoi',
      'popup.stt': 'Sous-titres en direct',
      'popup.sttDesc': 'Audio du flux → texte → traduction',
      'popup.myLanguage': 'Ma langue',
      'popup.chatLanguage': 'Langue du chat',
      'popup.test': 'Tester',
      'popup.settings': 'Réglages',
      'popup.ready': 'prêt',
      'popup.saved': 'enregistré',
      'popup.error': 'Erreur : {0}',
      'popup.testing': 'test en cours …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'aucun modèle',

      'provider.ollama': 'Ollama',
      'provider.openai': 'Compatible OpenAI',
      'provider.nmt': 'Serveur NMT',

      'options.heroText': 'Entièrement local : traduction du chat, vos propres messages et sous-titres en temps réel optionnels.',

      'section.ui': 'Interface et langue',
      'section.model': 'Modèle local',
      'section.incoming': 'Traduction du chat (entrant)',
      'section.outgoing': 'Vos messages (sortant)',
      'section.stt': 'Sous-titres en direct (parole vers texte)',

      'label.uiLanguage': 'Langue de l’interface',
      'option.uiAuto': 'Automatique ({0})',
      'hint.uiLanguage': 'S’applique au panneau, aux réglages et aux infos dans le chat. « Automatique » suit la langue du navigateur.',

      'label.provider': 'Connexion',
      'hint.provider': 'Toutes les variantes tournent uniquement sur votre machine ou votre réseau.',
      'label.baseUrl': 'URL de base',
      'hint.baseUrl': 'Ollama : <code>http://127.0.0.1:11434</code> · LM Studio : <code>http://127.0.0.1:1234</code> · llama.cpp / NMT : <code>http://127.0.0.1:8080</code> ou <code>:8766</code>',
      'label.model': 'Modèle',
      'models.load': 'Charger les modèles',
      'label.apiKey': 'Clé API (facultatif)',
      'placeholder.apiKey': 'uniquement pour les serveurs compatibles OpenAI avec authentification',
      'label.keepAlive': 'Garder le modèle en RAM',
      'hint.keepAlive': 'Ollama : <code>30m</code>, <code>2h</code> ou <code>-1</code> (toujours).',
      'label.timeout': 'Délai par requête (ms)',

      'label.chatSourceLang': 'Langue du flux',
      'hint.chatSourceLang': '« Automatique » détecte la langue de chaque message.',
      'label.chatTargetLang': 'Langue cible pour moi',
      'label.incomingDisplay': 'Affichage',
      'option.displayBelow': 'Traduction sous l’original',
      'option.displayReplace': 'Traduction seule',
      'switch.incomingTitle': 'Traduire le chat automatiquement',
      'switch.incomingDesc': 'Les nouveaux messages sont traduits en continu.',

      'label.outgoingTargetLang': 'Langue cible dans le chat',
      'hint.outgoingTargetLang': 'Votre texte est traduit dans cette langue avant l’envoi.',
      'switch.outgoingTitle': 'Traduire ma saisie automatiquement',
      'switch.outgoingDesc': 'Entrée dans le champ traduit d’abord, puis envoie.',
      'switch.autoSendTitle': 'Envoyer juste après la traduction',
      'switch.autoSendDesc': 'Désactivé : la traduction reste dans le champ pour vérification.',

      'label.sttUrl': 'URL du serveur STT',
      'hint.sttUrl': 'Serveur local de <code>server/stt_server.py</code>. Le backend (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) est choisi avec <code>--backend</code> au démarrage ; les sous-titres l’affichent à la connexion. L’audio passe par HTTP : une adresse <code>ws://</code> est convertie vers le même hôte et port.',
      'label.sttSourceLang': 'Langue parlée',
      'label.sttLayout': 'Affichage',
      'option.layoutWindow': 'Fenêtre flottante (déplaçable)',
      'option.layoutBanner': 'Bandeau au-dessus du lecteur',
      'hint.sttLayout': 'Dans la fenêtre : faites glisser l’en-tête pour déplacer, redimensionnez en bas à droite, double-clic sur l’en-tête pour réinitialiser.',
      'label.sttPosition': 'Position du bandeau',
      'option.bottom': 'En bas',
      'option.top': 'En haut',
      'label.window': 'Fenêtre',
      'button.resetWindow': 'Réinitialiser la position',
      'hint.window': 'La taille et la position sont enregistrées et valent pour tous les flux.',
      'label.fontSize': 'Taille du texte',
      'label.history': 'Historique (lignes)',
      'option.history1': '1 – ligne actuelle seulement',
      'hint.history': 'Les phrases précédentes restent visibles et s’estompent pour que vous puissiez suivre.',
      'label.autoHide': 'Masquer après (secondes)',
      'hint.autoHide': '0 = jamais masquer. S’applique tant qu’aucun nouveau sous-titre n’arrive.',
      'switch.sttEnabledTitle': 'Activer les sous-titres',
      'switch.sttEnabledDesc': 'L’audio du flux est transcrit et traduit localement.',
      'switch.sttTranslateTitle': 'Traduire la transcription',
      'switch.sttTranslateDesc': 'Désactivé : seul le texte original est affiché.',
      'switch.sttPartialsTitle': 'Traduire les résultats intermédiaires',
      'switch.sttPartialsDesc': 'Affichage plus rapide, mais plus d’appels au modèle.',
      'switch.sttOriginalTitle': 'Afficher le texte original',
      'switch.sttOriginalDesc': 'Deuxième ligne, plus petite, sous la traduction.',

      'button.save': 'Enregistrer',
      'button.test': 'Tester la connexion',
      'button.clearCache': 'Vider le cache',

      'status.ready': 'prêt',
      'status.missingBaseUrl': 'URL de base manquante',
      'status.missingModel': 'Modèle manquant',
      'status.permissionDenied': 'Autorisation pour {0} refusée',
      'status.saved': 'Enregistré · {0}',
      'status.saveFailed': 'Échec de l’enregistrement : {0}',
      'status.testing': 'Test de la connexion …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'Erreur : {0}',
      'status.loadingModels': 'Chargement des modèles …',
      'status.modelsFailed': 'Modèles indisponibles : {0}',
      'status.modelsFound': '{0} modèle(s) trouvé(s)',
      'status.cacheCleared': 'Cache de traduction vidé',
      'status.windowReset': 'Position de la fenêtre réinitialisée',
      'status.windowResetFailed': 'Échec de la réinitialisation : {0}',
      'status.nmtHint': 'NMT : lancez server/mt_server.py (port 8766) et fixez la langue source',
      'status.uiLanguageChanged': 'Langue changée : réglages enregistrés',

      'result.input': 'Entrée :',
      'result.translation': 'Traduction :',
      'result.duration': 'Durée :',

      'badge.translating': 'Traduction …',
      'badge.translateFailed': 'Traduction échouée : Entrée envoie l’original',
      'badge.inputRejected': 'Le champ n’a pas accepté le texte : votre original est revenu',
      'badge.enterSends': 'Entrée envoie la traduction',
      'badge.sent': 'envoyé → {0}',
      'badge.sendFailed': 'Envoi échoué : la traduction est dans le champ, Entrée l’envoie',
      'badge.unreachable': 'Traduction injoignable : Entrée envoie l’original',
      'chat.error': '⚠ Traduction échouée',

      'pill.on': 'ON',
      'pill.off': 'OFF',
      'pill.chatTitleOn': 'Désactiver la traduction du chat',
      'pill.chatTitleOff': 'Activer la traduction du chat',
      'pill.outTitleOn': 'Désactiver la traduction de ma saisie → {0}',
      'pill.outTitleOff': 'Activer la traduction de ma saisie → {0}',

      'window.dragHint': 'Glisser pour déplacer, double-clic pour réinitialiser',
      'window.label': 'Sous-titres',

      'stt.connecting': 'Connexion au serveur STT local …',
      'stt.unavailable': 'STT indisponible : {0}',
      'stt.ready': 'STT prêt',
      'stt.readyWith': 'STT prêt : {0}',
      'stt.streaming': ' (streaming)',
      'stt.error': 'Erreur STT',
      'stt.noAudio': 'STT prêt – mais aucun audio du lecteur (le flux tourne-t-il ?)',

      'error.noBaseUrl': 'Aucune URL de base configurée',
      'error.noModel': 'Aucun modèle configuré',
      'error.unexpected': 'Réponse inattendue du fournisseur',
      'error.timeout': 'Délai dépassé après {0}s',
      'error.noResponse': 'Réponse non attribuable',
      'error.empty': 'Traduction vide',
      'error.translateFailed': 'Traduction échouée',
      'error.invalidUrl': 'URL invalide',
      'error.audioUpload': 'Échec de l’envoi audio ({0})',
      'error.sttUnreachable': 'Serveur STT injoignable ({0})',
      'error.sttNoSession': 'Le serveur STT n’a renvoyé aucun identifiant de session',
      'error.sttTooOld': 'Serveur STT trop ancien : relancez stt_server.py ({0})',

      'test.sample': 'Bonjour ! Comment allez-vous ?'
    },

    'pt-BR': {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Configurações',

      'popup.chat': 'Traduzir o chat',
      'popup.chatDesc': 'Mensagens recebidas',
      'popup.outgoing': 'Traduzir minha mensagem',
      'popup.outgoingDesc': 'Converter antes de enviar',
      'popup.stt': 'Legendas ao vivo',
      'popup.sttDesc': 'Áudio da live → texto → tradução',
      'popup.myLanguage': 'Meu idioma',
      'popup.chatLanguage': 'Idioma do chat',
      'popup.test': 'Testar',
      'popup.settings': 'Configurações',
      'popup.ready': 'pronto',
      'popup.saved': 'salvo',
      'popup.error': 'Erro: {0}',
      'popup.testing': 'testando …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'nenhum modelo',

      'provider.ollama': 'Ollama',
      'provider.openai': 'Compatível com OpenAI',
      'provider.nmt': 'Servidor NMT',

      'options.heroText': 'Totalmente local: tradução do chat, suas próprias mensagens e legendas em tempo real opcionais.',

      'section.ui': 'Interface e idioma',
      'section.model': 'Modelo local',
      'section.incoming': 'Tradução do chat (recebido)',
      'section.outgoing': 'Suas mensagens (envio)',
      'section.stt': 'Legendas ao vivo (fala para texto)',

      'label.uiLanguage': 'Idioma da interface',
      'option.uiAuto': 'Automático ({0})',
      'hint.uiLanguage': 'Vale para o painel, as configurações e os avisos no chat. “Automático” segue o idioma do navegador.',

      'label.provider': 'Conexão',
      'hint.provider': 'Todas as variantes rodam apenas na sua máquina ou na sua rede.',
      'label.baseUrl': 'URL base',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> ou <code>:8766</code>',
      'label.model': 'Modelo',
      'models.load': 'Carregar modelos',
      'label.apiKey': 'Chave de API (opcional)',
      'placeholder.apiKey': 'apenas em servidores compatíveis com OpenAI com autenticação',
      'label.keepAlive': 'Manter o modelo na RAM',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> ou <code>-1</code> (sempre).',
      'label.timeout': 'Tempo limite por requisição (ms)',

      'label.chatSourceLang': 'Idioma da live',
      'hint.chatSourceLang': '“Automático” detecta o idioma de cada mensagem.',
      'label.chatTargetLang': 'Idioma de destino para mim',
      'label.incomingDisplay': 'Exibição',
      'option.displayBelow': 'Tradução abaixo do original',
      'option.displayReplace': 'Somente a tradução',
      'switch.incomingTitle': 'Traduzir o chat automaticamente',
      'switch.incomingDesc': 'Novas mensagens são traduzidas continuamente.',

      'label.outgoingTargetLang': 'Idioma de destino no chat',
      'hint.outgoingTargetLang': 'Seu texto é traduzido para este idioma antes do envio.',
      'switch.outgoingTitle': 'Traduzir minha mensagem automaticamente',
      'switch.outgoingDesc': 'Enter no campo do chat traduz primeiro e depois envia.',
      'switch.autoSendTitle': 'Enviar logo após traduzir',
      'switch.autoSendDesc': 'Desligado: a tradução fica no campo para conferência.',

      'label.sttUrl': 'URL do servidor STT',
      'hint.sttUrl': 'Servidor local de <code>server/stt_server.py</code>. O backend (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) é escolhido com <code>--backend</code> ao iniciar o servidor; as legendas mostram qual é ao conectar. O áudio vai por HTTP – um endereço <code>ws://</code> é convertido para o mesmo host e porta.',
      'label.sttSourceLang': 'Idioma falado',
      'label.sttLayout': 'Exibição',
      'option.layoutWindow': 'Janela flutuante (arraste livremente)',
      'option.layoutBanner': 'Faixa sobre o player',
      'hint.sttLayout': 'Na janela: arraste o cabeçalho para mover, redimensione no canto inferior direito; clique duplo no cabeçalho restaura a posição.',
      'label.sttPosition': 'Posição da faixa',
      'option.bottom': 'Embaixo',
      'option.top': 'Em cima',
      'label.window': 'Janela',
      'button.resetWindow': 'Restaurar posição',
      'hint.window': 'Tamanho e posição são salvos e valem para todas as lives.',
      'label.fontSize': 'Tamanho da fonte',
      'label.history': 'Histórico (linhas)',
      'option.history1': '1 – apenas a linha atual',
      'hint.history': 'As frases anteriores continuam visíveis e vão ficando mais claras para você acompanhar.',
      'label.autoHide': 'Ocultar após (segundos)',
      'hint.autoHide': '0 = nunca ocultar. Vale enquanto não chegam novas legendas.',
      'switch.sttEnabledTitle': 'Ativar legendas',
      'switch.sttEnabledDesc': 'O áudio da live é transcrito e traduzido localmente.',
      'switch.sttTranslateTitle': 'Traduzir a transcrição',
      'switch.sttTranslateDesc': 'Desligado: apenas o texto original aparece.',
      'switch.sttPartialsTitle': 'Traduzir resultados parciais',
      'switch.sttPartialsDesc': 'Aparece mais rápido, mas com mais chamadas ao modelo.',
      'switch.sttOriginalTitle': 'Mostrar o texto original',
      'switch.sttOriginalDesc': 'Segunda linha, menor, abaixo da tradução.',

      'button.save': 'Salvar',
      'button.test': 'Testar conexão',
      'button.clearCache': 'Limpar cache',

      'status.ready': 'pronto',
      'status.missingBaseUrl': 'URL base ausente',
      'status.missingModel': 'Modelo ausente',
      'status.permissionDenied': 'Permissão para {0} negada',
      'status.saved': 'Salvo · {0}',
      'status.saveFailed': 'Falha ao salvar: {0}',
      'status.testing': 'Testando conexão …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'Erro: {0}',
      'status.loadingModels': 'Carregando modelos …',
      'status.modelsFailed': 'Modelos indisponíveis: {0}',
      'status.modelsFound': '{0} modelo(s) encontrado(s)',
      'status.cacheCleared': 'Cache de tradução limpo',
      'status.windowReset': 'Posição da janela restaurada',
      'status.windowResetFailed': 'Falha ao restaurar: {0}',
      'status.nmtHint': 'NMT: inicie server/mt_server.py (porta 8766) e fixe o idioma de origem',
      'status.uiLanguageChanged': 'Idioma alterado: configurações salvas',

      'result.input': 'Entrada:',
      'result.translation': 'Tradução:',
      'result.duration': 'Duração:',

      'badge.translating': 'Traduzindo …',
      'badge.translateFailed': 'Tradução falhou – Enter envia o original',
      'badge.inputRejected': 'O campo não aceitou o texto – seu original voltou',
      'badge.enterSends': 'Enter envia a tradução',
      'badge.sent': 'enviado → {0}',
      'badge.sendFailed': 'Envio falhou – a tradução está no campo, Enter a envia',
      'badge.unreachable': 'Tradução indisponível – Enter envia o original',
      'chat.error': '⚠ Tradução falhou',

      'pill.on': 'SIM',
      'pill.off': 'NÃO',
      'pill.chatTitleOn': 'Desativar a tradução do chat',
      'pill.chatTitleOff': 'Ativar a tradução do chat',
      'pill.outTitleOn': 'Desativar a tradução da minha mensagem → {0}',
      'pill.outTitleOff': 'Ativar a tradução da minha mensagem → {0}',

      'window.dragHint': 'Arraste para mover, clique duplo para restaurar',
      'window.label': 'Legendas',

      'stt.connecting': 'Conectando ao servidor STT local …',
      'stt.unavailable': 'STT indisponível: {0}',
      'stt.ready': 'STT pronto',
      'stt.readyWith': 'STT pronto: {0}',
      'stt.streaming': ' (streaming)',
      'stt.error': 'Erro de STT',
      'stt.noAudio': 'STT pronto – mas sem áudio do player (a live está rodando?)',

      'error.noBaseUrl': 'Nenhuma URL base configurada',
      'error.noModel': 'Nenhum modelo configurado',
      'error.unexpected': 'Resposta inesperada do provedor',
      'error.timeout': 'Tempo esgotado após {0}s',
      'error.noResponse': 'Resposta não atribuível',
      'error.empty': 'Tradução vazia',
      'error.translateFailed': 'Tradução falhou',
      'error.invalidUrl': 'URL inválida',
      'error.audioUpload': 'Falha no envio de áudio ({0})',
      'error.sttUnreachable': 'Servidor STT inacessível ({0})',
      'error.sttNoSession': 'O servidor STT não retornou um id de sessão',
      'error.sttTooOld': 'Servidor STT muito antigo: reinicie o stt_server.py ({0})',

      'test.sample': 'Olá! Como você está?'
    },

    ru: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – Настройки',

      'popup.chat': 'Переводить чат',
      'popup.chatDesc': 'Входящие сообщения',
      'popup.outgoing': 'Переводить мой текст',
      'popup.outgoingDesc': 'Преобразовать перед отправкой',
      'popup.stt': 'Живые субтитры',
      'popup.sttDesc': 'Аудио стрима → текст → перевод',
      'popup.myLanguage': 'Мой язык',
      'popup.chatLanguage': 'Язык чата',
      'popup.test': 'Проверить',
      'popup.settings': 'Настройки',
      'popup.ready': 'готово',
      'popup.saved': 'сохранено',
      'popup.error': 'Ошибка: {0}',
      'popup.testing': 'проверка …',
      'popup.testOk': 'OK ({0} мс) → {1}',
      'popup.noModel': 'нет модели',

      'provider.ollama': 'Ollama',
      'provider.openai': 'Совместимый с OpenAI',
      'provider.nmt': 'Сервер NMT',

      'options.heroText': 'Полностью локально: перевод чата, своих сообщений и необязательные субтитры в реальном времени.',

      'section.ui': 'Интерфейс и язык',
      'section.model': 'Локальная модель',
      'section.incoming': 'Перевод чата (входящий)',
      'section.outgoing': 'Ваши сообщения (исходящие)',
      'section.stt': 'Живые субтитры (речь в текст)',

      'label.uiLanguage': 'Язык интерфейса',
      'option.uiAuto': 'Автоматически ({0})',
      'hint.uiLanguage': 'Действует для панели, настроек и подсказок в чате. «Автоматически» — язык браузера.',

      'label.provider': 'Подключение',
      'hint.provider': 'Все варианты работают только на вашем компьютере или в вашей сети.',
      'label.baseUrl': 'Базовый URL',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> или <code>:8766</code>',
      'label.model': 'Модель',
      'models.load': 'Загрузить модели',
      'label.apiKey': 'API-ключ (необязательно)',
      'placeholder.apiKey': 'только для серверов, совместимых с OpenAI, с авторизацией',
      'label.keepAlive': 'Держать модель в RAM',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> или <code>-1</code> (постоянно).',
      'label.timeout': 'Тайм-аут на запрос (мс)',

      'label.chatSourceLang': 'Язык в стриме',
      'hint.chatSourceLang': '«Автоматически» определяет язык каждого сообщения.',
      'label.chatTargetLang': 'Целевой язык для меня',
      'label.incomingDisplay': 'Отображение',
      'option.displayBelow': 'Перевод под оригиналом',
      'option.displayReplace': 'Только перевод',
      'switch.incomingTitle': 'Переводить чат автоматически',
      'switch.incomingDesc': 'Новые сообщения переводятся непрерывно.',

      'label.outgoingTargetLang': 'Целевой язык в чате',
      'hint.outgoingTargetLang': 'Ваш текст переводится на этот язык перед отправкой.',
      'switch.outgoingTitle': 'Переводить мой текст автоматически',
      'switch.outgoingDesc': 'Enter в поле чата сначала переводит, затем отправляет.',
      'switch.autoSendTitle': 'Отправлять сразу после перевода',
      'switch.autoSendDesc': 'Выкл.: перевод остаётся в поле для проверки.',

      'label.sttUrl': 'URL STT-сервера',
      'hint.sttUrl': 'Локальный сервер из <code>server/stt_server.py</code>. Бэкенд (faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe) выбирается при запуске через <code>--backend</code>; субтитры показывают его при подключении. Аудио идёт по HTTP — адрес <code>ws://</code> автоматически преобразуется в тот же хост и порт.',
      'label.sttSourceLang': 'Язык речи',
      'label.sttLayout': 'Отображение',
      'option.layoutWindow': 'Плавающее окно (перетаскивается)',
      'option.layoutBanner': 'Баннер над плеером',
      'hint.sttLayout': 'В окне: тяните за заголовок, размер меняйте в правом нижнем углу, двойной клик по заголовку сбрасывает позицию.',
      'label.sttPosition': 'Положение баннера',
      'option.bottom': 'Снизу',
      'option.top': 'Сверху',
      'label.window': 'Окно',
      'button.resetWindow': 'Сбросить позицию',
      'hint.window': 'Размер и позиция сохраняются и действуют для всех стримов.',
      'label.fontSize': 'Размер шрифта',
      'label.history': 'История (строк)',
      'option.history1': '1 – только текущая строка',
      'hint.history': 'Предыдущие фразы остаются видимыми и постепенно бледнеют, чтобы вы успевали читать.',
      'label.autoHide': 'Скрывать через (секунд)',
      'hint.autoHide': '0 = не скрывать. Действует, пока не приходят новые субтитры.',
      'switch.sttEnabledTitle': 'Включить субтитры',
      'switch.sttEnabledDesc': 'Аудио стрима распознаётся и переводится локально.',
      'switch.sttTranslateTitle': 'Переводить расшифровку',
      'switch.sttTranslateDesc': 'Выкл.: показывается только оригинал.',
      'switch.sttPartialsTitle': 'Переводить промежуточные результаты',
      'switch.sttPartialsDesc': 'Быстрее появляется, но больше вызовов модели.',
      'switch.sttOriginalTitle': 'Показывать оригинал',
      'switch.sttOriginalDesc': 'Вторая, меньшая строка под переводом.',

      'button.save': 'Сохранить',
      'button.test': 'Проверить подключение',
      'button.clearCache': 'Очистить кэш',

      'status.ready': 'готово',
      'status.missingBaseUrl': 'Не указан базовый URL',
      'status.missingModel': 'Не указана модель',
      'status.permissionDenied': 'Доступ к {0} запрещён',
      'status.saved': 'Сохранено · {0}',
      'status.saveFailed': 'Не удалось сохранить: {0}',
      'status.testing': 'Проверяю подключение …',
      'status.testOk': 'OK · {0} мс · {1}',
      'status.error': 'Ошибка: {0}',
      'status.loadingModels': 'Загружаю модели …',
      'status.modelsFailed': 'Модели недоступны: {0}',
      'status.modelsFound': 'Найдено моделей: {0}',
      'status.cacheCleared': 'Кэш перевода очищен',
      'status.windowReset': 'Позиция окна сброшена',
      'status.windowResetFailed': 'Не удалось сбросить: {0}',
      'status.nmtHint': 'NMT: запустите server/mt_server.py (порт 8766) и задайте исходный язык',
      'status.uiLanguageChanged': 'Язык изменён — настройки сохранены',

      'result.input': 'Вход:',
      'result.translation': 'Перевод:',
      'result.duration': 'Время:',

      'badge.translating': 'Перевожу …',
      'badge.translateFailed': 'Перевод не удался – Enter отправит оригинал',
      'badge.inputRejected': 'Поле не приняло текст – ваш оригинал восстановлен',
      'badge.enterSends': 'Enter отправит перевод',
      'badge.sent': 'отправлено → {0}',
      'badge.sendFailed': 'Отправка не удалась – перевод в поле, Enter отправит его',
      'badge.unreachable': 'Перевод недоступен – Enter отправит оригинал',
      'chat.error': '⚠ Перевод не удался',

      'pill.on': 'ВКЛ',
      'pill.off': 'ВЫКЛ',
      'pill.chatTitleOn': 'Выключить перевод чата',
      'pill.chatTitleOff': 'Включить перевод чата',
      'pill.outTitleOn': 'Выключить перевод моего текста → {0}',
      'pill.outTitleOff': 'Включить перевод моего текста → {0}',

      'window.dragHint': 'Тяните для перемещения, двойной клик сбрасывает позицию',
      'window.label': 'Субтитры',

      'stt.connecting': 'Подключаюсь к локальному STT-серверу …',
      'stt.unavailable': 'STT недоступен: {0}',
      'stt.ready': 'STT готов',
      'stt.readyWith': 'STT готов: {0}',
      'stt.streaming': ' (потоково)',
      'stt.error': 'Ошибка STT',
      'stt.noAudio': 'STT готов, но нет аудио от плеера (стрим запущен?)',

      'error.noBaseUrl': 'Базовый URL не настроен',
      'error.noModel': 'Модель не настроена',
      'error.unexpected': 'Неожиданный ответ провайдера',
      'error.timeout': 'Превышено время ожидания ({0} с)',
      'error.noResponse': 'Ответ не удалось сопоставить',
      'error.empty': 'Пустой перевод',
      'error.translateFailed': 'Перевод не удался',
      'error.invalidUrl': 'Неверный URL',
      'error.audioUpload': 'Не удалось отправить аудио ({0})',
      'error.sttUnreachable': 'STT-сервер недоступен ({0})',
      'error.sttNoSession': 'STT-сервер не вернул идентификатор сессии',
      'error.sttTooOld': 'STT-сервер слишком старый – перезапустите stt_server.py ({0})',

      'test.sample': 'Привет! Как дела?'
    },

    ja: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – 設定',

      'popup.chat': 'チャットを翻訳',
      'popup.chatDesc': '受信メッセージ',
      'popup.outgoing': '入力を翻訳',
      'popup.outgoingDesc': '送信前に変換',
      'popup.stt': 'ライブ字幕',
      'popup.sttDesc': '配信音声 → テキスト → 翻訳',
      'popup.myLanguage': '自分の言語',
      'popup.chatLanguage': 'チャットの言語',
      'popup.test': 'テスト',
      'popup.settings': '設定',
      'popup.ready': '準備完了',
      'popup.saved': '保存しました',
      'popup.error': 'エラー: {0}',
      'popup.testing': 'テスト中 …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': 'モデル未設定',

      'provider.ollama': 'Ollama',
      'provider.openai': 'OpenAI 互換',
      'provider.nmt': 'NMT サーバー',

      'options.heroText': '完全ローカル: チャット翻訳、自分のメッセージ、オプションのリアルタイム字幕。',

      'section.ui': '画面と言語',
      'section.model': 'ローカルモデル',
      'section.incoming': 'チャット翻訳（受信）',
      'section.outgoing': '自分のメッセージ（送信）',
      'section.stt': 'ライブ字幕（音声認識）',

      'label.uiLanguage': '表示言語',
      'option.uiAuto': '自動（{0}）',
      'hint.uiLanguage': 'ポップアップ、設定、チャット内のヒントに適用されます。「自動」はブラウザの言語に従います。',

      'label.provider': '接続方式',
      'hint.provider': 'どの方式もお使いの PC またはネットワーク内だけで動作します。',
      'label.baseUrl': 'ベース URL',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> または <code>:8766</code>',
      'label.model': 'モデル',
      'models.load': 'モデルを読み込む',
      'label.apiKey': 'API キー（任意）',
      'placeholder.apiKey': '認証ありの OpenAI 互換サーバーのみ',
      'label.keepAlive': 'モデルを RAM に保持',
      'hint.keepAlive': 'Ollama: <code>30m</code>、<code>2h</code>、<code>-1</code>（常時）。',
      'label.timeout': 'リクエストのタイムアウト（ms）',

      'label.chatSourceLang': '配信の言語',
      'hint.chatSourceLang': '「自動」はメッセージごとに言語を判定します。',
      'label.chatTargetLang': '自分の表示言語',
      'label.incomingDisplay': '表示方法',
      'option.displayBelow': '原文の下に翻訳',
      'option.displayReplace': '翻訳のみ',
      'switch.incomingTitle': 'チャットを自動翻訳',
      'switch.incomingDesc': '新しいメッセージを継続的に翻訳します。',

      'label.outgoingTargetLang': 'チャットの言語',
      'hint.outgoingTargetLang': '送信前にこの言語へ翻訳します。',
      'switch.outgoingTitle': '入力を自動翻訳',
      'switch.outgoingDesc': 'チャット欄で Enter を押すと、まず翻訳してから送信します。',
      'switch.autoSendTitle': '翻訳後すぐに送信',
      'switch.autoSendDesc': 'オフ: 翻訳文は確認用に入力欄へ残ります。',

      'label.sttUrl': 'STT サーバーの URL',
      'hint.sttUrl': 'ローカルサーバー <code>server/stt_server.py</code>。バックエンド（faster-whisper、Qwen3-ASR、Nemotron 3.5 Transcribe）は起動時に <code>--backend</code> で選びます。接続時に字幕へ表示されます。音声は HTTP で送信され、<code>ws://</code> は同じホスト・ポートへ自動変換されます。',
      'label.sttSourceLang': '話されている言語',
      'label.sttLayout': '表示方法',
      'option.layoutWindow': 'フローティングウィンドウ（自由に移動）',
      'option.layoutBanner': 'プレーヤー上のバナー',
      'hint.sttLayout': 'ウィンドウ: ヘッダーをドラッグで移動、右下でサイズ変更、ヘッダーをダブルクリックで位置を戻します。',
      'label.sttPosition': 'バナーの位置',
      'option.bottom': '下',
      'option.top': '上',
      'label.window': 'ウィンドウ',
      'button.resetWindow': '位置をリセット',
      'hint.window': 'サイズと位置は保存され、すべての配信に適用されます。',
      'label.fontSize': '文字サイズ',
      'label.history': '履歴（行数）',
      'option.history1': '1 – 現在の行のみ',
      'hint.history': '前の文も表示されたまま薄くなるので、読み返せます。',
      'label.autoHide': '非表示までの秒数',
      'hint.autoHide': '0 = 非表示にしない。新しい字幕が来ない間だけ適用されます。',
      'switch.sttEnabledTitle': '字幕を有効にする',
      'switch.sttEnabledDesc': '配信音声をローカルで文字起こし・翻訳します。',
      'switch.sttTranslateTitle': '文字起こしを翻訳',
      'switch.sttTranslateDesc': 'オフ: 原文のみ表示します。',
      'switch.sttPartialsTitle': '中間結果も翻訳',
      'switch.sttPartialsDesc': '表示は速くなりますが、モデル呼び出しが増えます。',
      'switch.sttOriginalTitle': '原文も表示',
      'switch.sttOriginalDesc': '翻訳の下に小さく原文を表示します。',

      'button.save': '保存',
      'button.test': '接続テスト',
      'button.clearCache': 'キャッシュを消去',

      'status.ready': '準備完了',
      'status.missingBaseUrl': 'ベース URL がありません',
      'status.missingModel': 'モデルがありません',
      'status.permissionDenied': '{0} の権限が拒否されました',
      'status.saved': '保存しました · {0}',
      'status.saveFailed': '保存に失敗しました: {0}',
      'status.testing': '接続をテスト中 …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': 'エラー: {0}',
      'status.loadingModels': 'モデルを読み込み中 …',
      'status.modelsFailed': 'モデルを取得できません: {0}',
      'status.modelsFound': '{0} 件のモデル',
      'status.cacheCleared': '翻訳キャッシュを消去しました',
      'status.windowReset': 'ウィンドウ位置をリセットしました',
      'status.windowResetFailed': 'リセットに失敗しました: {0}',
      'status.nmtHint': 'NMT: server/mt_server.py を起動（ポート 8766）、原文言語を固定してください',
      'status.uiLanguageChanged': '言語を変更しました – 設定を保存しました',

      'result.input': '入力:',
      'result.translation': '翻訳:',
      'result.duration': '所要時間:',

      'badge.translating': '翻訳中 …',
      'badge.translateFailed': '翻訳に失敗 – Enter で原文を送信します',
      'badge.inputRejected': '入力欄がテキストを受け付けませんでした – 原文に戻しました',
      'badge.enterSends': 'Enter で翻訳を送信します',
      'badge.sent': '送信しました → {0}',
      'badge.sendFailed': '送信に失敗 – 翻訳は入力欄にあります。Enter で送信できます',
      'badge.unreachable': '翻訳サーバーに接続できません – Enter で原文を送信します',
      'chat.error': '⚠ 翻訳に失敗しました',

      'pill.on': 'オン',
      'pill.off': 'オフ',
      'pill.chatTitleOn': 'チャット翻訳をオフにする',
      'pill.chatTitleOff': 'チャット翻訳をオンにする',
      'pill.outTitleOn': '入力翻訳をオフにする → {0}',
      'pill.outTitleOff': '入力翻訳をオンにする → {0}',

      'window.dragHint': 'ドラッグで移動、ダブルクリックで位置をリセット',
      'window.label': '字幕',

      'stt.connecting': 'ローカル STT サーバーに接続中 …',
      'stt.unavailable': 'STT 利用不可: {0}',
      'stt.ready': 'STT 準備完了',
      'stt.readyWith': 'STT 準備完了: {0}',
      'stt.streaming': '（ストリーミング）',
      'stt.error': 'STT エラー',
      'stt.noAudio': 'STT は準備完了ですが、プレーヤーの音声がありません（配信は再生中ですか？）',

      'error.noBaseUrl': 'ベース URL が設定されていません',
      'error.noModel': 'モデルが設定されていません',
      'error.unexpected': 'プロバイダーの応答が想定外です',
      'error.timeout': '{0} 秒でタイムアウトしました',
      'error.noResponse': '応答を対応付けできません',
      'error.empty': '翻訳が空です',
      'error.translateFailed': '翻訳に失敗しました',
      'error.invalidUrl': 'URL が無効です',
      'error.audioUpload': '音声の送信に失敗しました（{0}）',
      'error.sttUnreachable': 'STT サーバーに接続できません（{0}）',
      'error.sttNoSession': 'STT サーバーがセッション ID を返しませんでした',
      'error.sttTooOld': 'STT サーバーが古すぎます – stt_server.py を再起動してください（{0}）',

      'test.sample': 'こんにちは！元気ですか？'
    },

    ko: {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – 설정',

      'popup.chat': '채팅 번역',
      'popup.chatDesc': '받은 메시지',
      'popup.outgoing': '내 입력 번역',
      'popup.outgoingDesc': '보내기 전에 변환',
      'popup.stt': '실시간 자막',
      'popup.sttDesc': '방송 오디오 → 텍스트 → 번역',
      'popup.myLanguage': '내 언어',
      'popup.chatLanguage': '채팅 언어',
      'popup.test': '테스트',
      'popup.settings': '설정',
      'popup.ready': '준비됨',
      'popup.saved': '저장됨',
      'popup.error': '오류: {0}',
      'popup.testing': '테스트 중 …',
      'popup.testOk': 'OK ({0} ms) → {1}',
      'popup.noModel': '모델 없음',

      'provider.ollama': 'Ollama',
      'provider.openai': 'OpenAI 호환',
      'provider.nmt': 'NMT 서버',

      'options.heroText': '완전 로컬: 채팅 번역, 내 메시지, 선택형 실시간 자막.',

      'section.ui': '화면 및 언어',
      'section.model': '로컬 모델',
      'section.incoming': '채팅 번역(수신)',
      'section.outgoing': '내 메시지(발신)',
      'section.stt': '실시간 자막(음성 인식)',

      'label.uiLanguage': '인터페이스 언어',
      'option.uiAuto': '자동 ({0})',
      'hint.uiLanguage': '팝업, 설정, 채팅 안내에 적용됩니다. "자동"은 브라우저 언어를 따릅니다.',

      'label.provider': '연결 방식',
      'hint.provider': '모든 방식은 내 PC 또는 내 네트워크에서만 실행됩니다.',
      'label.baseUrl': '기본 URL',
      'hint.baseUrl': 'Ollama: <code>http://127.0.0.1:11434</code> · LM Studio: <code>http://127.0.0.1:1234</code> · llama.cpp / NMT: <code>http://127.0.0.1:8080</code> 또는 <code>:8766</code>',
      'label.model': '모델',
      'models.load': '모델 불러오기',
      'label.apiKey': 'API 키 (선택)',
      'placeholder.apiKey': '인증이 있는 OpenAI 호환 서버에서만',
      'label.keepAlive': '모델을 RAM에 유지',
      'hint.keepAlive': 'Ollama: <code>30m</code>, <code>2h</code> 또는 <code>-1</code>(항상).',
      'label.timeout': '요청 제한 시간(ms)',

      'label.chatSourceLang': '방송 언어',
      'hint.chatSourceLang': '"자동"은 메시지마다 언어를 감지합니다.',
      'label.chatTargetLang': '내 대상 언어',
      'label.incomingDisplay': '표시 방식',
      'option.displayBelow': '원문 아래에 번역',
      'option.displayReplace': '번역만 표시',
      'switch.incomingTitle': '채팅 자동 번역',
      'switch.incomingDesc': '새 메시지를 계속 번역합니다.',

      'label.outgoingTargetLang': '채팅 대상 언어',
      'hint.outgoingTargetLang': '보내기 전에 이 언어로 번역합니다.',
      'switch.outgoingTitle': '내 입력 자동 번역',
      'switch.outgoingDesc': '채팅창에서 Enter를 누르면 먼저 번역한 뒤 전송합니다.',
      'switch.autoSendTitle': '번역 후 바로 전송',
      'switch.autoSendDesc': '끄면 번역문이 확인용으로 입력창에 남습니다.',

      'label.sttUrl': 'STT 서버 URL',
      'hint.sttUrl': '로컬 서버 <code>server/stt_server.py</code>. 백엔드(faster-whisper, Qwen3-ASR, Nemotron 3.5 Transcribe)는 서버 시작 시 <code>--backend</code>로 선택하며 자막에 표시됩니다. 오디오는 HTTP로 전송되고 <code>ws://</code> 주소는 같은 호스트·포트로 자동 변환됩니다.',
      'label.sttSourceLang': '말하는 언어',
      'label.sttLayout': '표시 방식',
      'option.layoutWindow': '떠 있는 창(자유롭게 이동)',
      'option.layoutBanner': '플레이어 위 배너',
      'hint.sttLayout': '창에서는 헤더를 끌어 이동하고 오른쪽 아래에서 크기를 조절하며, 헤더를 두 번 클릭하면 위치가 초기화됩니다.',
      'label.sttPosition': '배너 위치',
      'option.bottom': '아래',
      'option.top': '위',
      'label.window': '창',
      'button.resetWindow': '위치 초기화',
      'hint.window': '크기와 위치는 저장되어 모든 방송에 적용됩니다.',
      'label.fontSize': '글자 크기',
      'label.history': '기록(줄)',
      'option.history1': '1 – 현재 줄만',
      'hint.history': '이전 문장은 그대로 남고 점점 흐려져서 놓치지 않고 읽을 수 있습니다.',
      'label.autoHide': '숨김 시간(초)',
      'hint.autoHide': '0 = 숨기지 않음. 새 자막이 없을 때만 적용됩니다.',
      'switch.sttEnabledTitle': '자막 사용',
      'switch.sttEnabledDesc': '방송 오디오를 로컬에서 받아쓰고 번역합니다.',
      'switch.sttTranslateTitle': '받아쓴 글 번역',
      'switch.sttTranslateDesc': '끄면 원문만 표시합니다.',
      'switch.sttPartialsTitle': '중간 결과도 번역',
      'switch.sttPartialsDesc': '더 빨리 표시되지만 모델 호출이 늘어납니다.',
      'switch.sttOriginalTitle': '원문 함께 표시',
      'switch.sttOriginalDesc': '번역 아래에 작은 줄로 표시합니다.',

      'button.save': '저장',
      'button.test': '연결 테스트',
      'button.clearCache': '캐시 비우기',

      'status.ready': '준비됨',
      'status.missingBaseUrl': '기본 URL 없음',
      'status.missingModel': '모델 없음',
      'status.permissionDenied': '{0} 권한이 거부되었습니다',
      'status.saved': '저장됨 · {0}',
      'status.saveFailed': '저장 실패: {0}',
      'status.testing': '연결 테스트 중 …',
      'status.testOk': 'OK · {0} ms · {1}',
      'status.error': '오류: {0}',
      'status.loadingModels': '모델 불러오는 중 …',
      'status.modelsFailed': '모델을 가져올 수 없습니다: {0}',
      'status.modelsFound': '모델 {0}개 발견',
      'status.cacheCleared': '번역 캐시를 비웠습니다',
      'status.windowReset': '창 위치를 초기화했습니다',
      'status.windowResetFailed': '초기화 실패: {0}',
      'status.nmtHint': 'NMT: server/mt_server.py 실행(포트 8766), 원문 언어를 고정하세요',
      'status.uiLanguageChanged': '언어가 변경되었습니다 – 설정 저장됨',

      'result.input': '입력:',
      'result.translation': '번역:',
      'result.duration': '소요:',

      'badge.translating': '번역 중 …',
      'badge.translateFailed': '번역 실패 – Enter를 누르면 원문을 보냅니다',
      'badge.inputRejected': '입력창이 텍스트를 받지 않았습니다 – 원문을 되돌렸습니다',
      'badge.enterSends': 'Enter를 누르면 번역을 보냅니다',
      'badge.sent': '전송됨 → {0}',
      'badge.sendFailed': '전송 실패 – 번역문이 입력창에 있습니다. Enter로 보내세요',
      'badge.unreachable': '번역 서버에 연결할 수 없습니다 – Enter를 누르면 원문을 보냅니다',
      'chat.error': '⚠ 번역 실패',

      'pill.on': '켜짐',
      'pill.off': '꺼짐',
      'pill.chatTitleOn': '채팅 번역 끄기',
      'pill.chatTitleOff': '채팅 번역 켜기',
      'pill.outTitleOn': '입력 번역 끄기 → {0}',
      'pill.outTitleOff': '입력 번역 켜기 → {0}',

      'window.dragHint': '끌어서 이동, 두 번 클릭하면 위치 초기화',
      'window.label': '자막',

      'stt.connecting': '로컬 STT 서버에 연결 중 …',
      'stt.unavailable': 'STT 사용 불가: {0}',
      'stt.ready': 'STT 준비됨',
      'stt.readyWith': 'STT 준비됨: {0}',
      'stt.streaming': ' (스트리밍)',
      'stt.error': 'STT 오류',
      'stt.noAudio': 'STT는 준비되었지만 플레이어 오디오가 없습니다 (방송이 재생 중인가요?)',

      'error.noBaseUrl': '기본 URL이 설정되지 않았습니다',
      'error.noModel': '모델이 설정되지 않았습니다',
      'error.unexpected': '공급자의 응답이 예상과 다릅니다',
      'error.timeout': '{0}초 후 시간 초과',
      'error.noResponse': '응답을 연결할 수 없습니다',
      'error.empty': '빈 번역',
      'error.translateFailed': '번역 실패',
      'error.invalidUrl': '잘못된 URL',
      'error.audioUpload': '오디오 업로드 실패({0})',
      'error.sttUnreachable': 'STT 서버에 연결할 수 없습니다({0})',
      'error.sttNoSession': 'STT 서버가 세션 ID를 반환하지 않았습니다',
      'error.sttTooOld': 'STT 서버가 너무 오래되었습니다 – stt_server.py를 다시 시작하세요({0})',

      'test.sample': '안녕하세요! 어떻게 지내세요?'
    },

    'zh-CN': {
      'app.popupTitle': 'Noodlefish',
      'app.settingsTitle': 'Noodlefish – 设置',

      'popup.chat': '翻译聊天',
      'popup.chatDesc': '收到的消息',
      'popup.outgoing': '翻译我的输入',
      'popup.outgoingDesc': '发送前转换',
      'popup.stt': '实时字幕',
      'popup.sttDesc': '直播音频 → 文本 → 翻译',
      'popup.myLanguage': '我的语言',
      'popup.chatLanguage': '聊天语言',
      'popup.test': '测试',
      'popup.settings': '设置',
      'popup.ready': '就绪',
      'popup.saved': '已保存',
      'popup.error': '错误：{0}',
      'popup.testing': '测试中 …',
      'popup.testOk': 'OK（{0} 毫秒）→ {1}',
      'popup.noModel': '未选择模型',

      'provider.ollama': 'Ollama',
      'provider.openai': '兼容 OpenAI',
      'provider.nmt': 'NMT 服务器',

      'options.heroText': '完全本地：聊天翻译、自己的消息以及可选的实时字幕。',

      'section.ui': '界面与语言',
      'section.model': '本地模型',
      'section.incoming': '聊天翻译（接收）',
      'section.outgoing': '我的消息（发送）',
      'section.stt': '实时字幕（语音转文字）',

      'label.uiLanguage': '界面语言',
      'option.uiAuto': '自动（{0}）',
      'hint.uiLanguage': '适用于弹窗、设置和聊天中的提示。“自动”跟随浏览器语言。',

      'label.provider': '连接方式',
      'hint.provider': '所有方式都只在你自己的电脑或网络中运行。',
      'label.baseUrl': '基础 URL',
      'hint.baseUrl': 'Ollama：<code>http://127.0.0.1:11434</code> · LM Studio：<code>http://127.0.0.1:1234</code> · llama.cpp / NMT：<code>http://127.0.0.1:8080</code> 或 <code>:8766</code>',
      'label.model': '模型',
      'models.load': '加载模型',
      'label.apiKey': 'API 密钥（可选）',
      'placeholder.apiKey': '仅适用于带身份验证的 OpenAI 兼容服务器',
      'label.keepAlive': '将模型保留在内存',
      'hint.keepAlive': 'Ollama：<code>30m</code>、<code>2h</code> 或 <code>-1</code>（永久）。',
      'label.timeout': '每次请求超时（毫秒）',

      'label.chatSourceLang': '直播语言',
      'hint.chatSourceLang': '“自动”会识别每条消息的语言。',
      'label.chatTargetLang': '我的目标语言',
      'label.incomingDisplay': '显示方式',
      'option.displayBelow': '译文显示在原文下方',
      'option.displayReplace': '只显示译文',
      'switch.incomingTitle': '自动翻译聊天',
      'switch.incomingDesc': '新消息会持续翻译。',

      'label.outgoingTargetLang': '聊天目标语言',
      'hint.outgoingTargetLang': '发送前会把你的文字翻译成该语言。',
      'switch.outgoingTitle': '自动翻译我的输入',
      'switch.outgoingDesc': '在聊天框按 Enter 会先翻译再发送。',
      'switch.autoSendTitle': '翻译后立即发送',
      'switch.autoSendDesc': '关闭时译文留在输入框中以便检查。',

      'label.sttUrl': 'STT 服务器 URL',
      'hint.sttUrl': '本地服务器 <code>server/stt_server.py</code>。后端（faster-whisper、Qwen3-ASR、Nemotron 3.5 Transcribe）在启动时通过 <code>--backend</code> 选择，字幕连接时会显示。音频通过 HTTP 传输，<code>ws://</code> 地址会自动映射到相同的主机和端口。',
      'label.sttSourceLang': '说话语言',
      'label.sttLayout': '显示方式',
      'option.layoutWindow': '浮动窗口（可自由拖动）',
      'option.layoutBanner': '播放器上方横幅',
      'hint.sttLayout': '窗口中：拖动标题栏移动，在右下角调整大小，双击标题栏复位位置。',
      'label.sttPosition': '横幅位置',
      'option.bottom': '底部',
      'option.top': '顶部',
      'label.window': '窗口',
      'button.resetWindow': '重置位置',
      'hint.window': '大小和位置会被保存，并适用于所有直播。',
      'label.fontSize': '字号',
      'label.history': '历史（行数）',
      'option.history1': '1 – 仅当前行',
      'hint.history': '之前的句子会保留并逐渐变淡，方便你跟读。',
      'label.autoHide': '多少秒后隐藏',
      'hint.autoHide': '0 = 从不隐藏。仅在没有新字幕时生效。',
      'switch.sttEnabledTitle': '启用字幕',
      'switch.sttEnabledDesc': '直播音频会在本地转写并翻译。',
      'switch.sttTranslateTitle': '翻译转写文本',
      'switch.sttTranslateDesc': '关闭时只显示原文。',
      'switch.sttPartialsTitle': '翻译中间结果',
      'switch.sttPartialsDesc': '显示更快，但模型调用更多。',
      'switch.sttOriginalTitle': '同时显示原文',
      'switch.sttOriginalDesc': '在译文下方显示较小的原文行。',

      'button.save': '保存',
      'button.test': '测试连接',
      'button.clearCache': '清除缓存',

      'status.ready': '就绪',
      'status.missingBaseUrl': '缺少基础 URL',
      'status.missingModel': '缺少模型',
      'status.permissionDenied': '已拒绝 {0} 的权限',
      'status.saved': '已保存 · {0}',
      'status.saveFailed': '保存失败：{0}',
      'status.testing': '正在测试连接 …',
      'status.testOk': 'OK · {0} 毫秒 · {1}',
      'status.error': '错误：{0}',
      'status.loadingModels': '正在加载模型 …',
      'status.modelsFailed': '无法获取模型：{0}',
      'status.modelsFound': '找到 {0} 个模型',
      'status.cacheCleared': '翻译缓存已清除',
      'status.windowReset': '窗口位置已重置',
      'status.windowResetFailed': '重置失败：{0}',
      'status.nmtHint': 'NMT：启动 server/mt_server.py（端口 8766），最好固定源语言',
      'status.uiLanguageChanged': '语言已更改 – 设置已保存',

      'result.input': '输入：',
      'result.translation': '译文：',
      'result.duration': '耗时：',

      'badge.translating': '翻译中 …',
      'badge.translateFailed': '翻译失败 – 按 Enter 发送原文',
      'badge.inputRejected': '输入框没有接受文本 – 已恢复你的原文',
      'badge.enterSends': '按 Enter 发送译文',
      'badge.sent': '已发送 → {0}',
      'badge.sendFailed': '发送失败 – 译文在输入框中，按 Enter 即可发送',
      'badge.unreachable': '无法连接翻译服务 – 按 Enter 发送原文',
      'chat.error': '⚠ 翻译失败',

      'pill.on': '开',
      'pill.off': '关',
      'pill.chatTitleOn': '关闭聊天翻译',
      'pill.chatTitleOff': '开启聊天翻译',
      'pill.outTitleOn': '关闭输入翻译 → {0}',
      'pill.outTitleOff': '开启输入翻译 → {0}',

      'window.dragHint': '拖动移动，双击复位位置',
      'window.label': '字幕',

      'stt.connecting': '正在连接本地 STT 服务器 …',
      'stt.unavailable': 'STT 不可用：{0}',
      'stt.ready': 'STT 就绪',
      'stt.readyWith': 'STT 就绪：{0}',
      'stt.streaming': '（流式）',
      'stt.error': 'STT 错误',
      'stt.noAudio': 'STT 就绪，但没有来自播放器的音频（直播在播放吗？）',

      'error.noBaseUrl': '未配置基础 URL',
      'error.noModel': '未配置模型',
      'error.unexpected': '服务提供方返回了意外响应',
      'error.timeout': '超过 {0} 秒超时',
      'error.noResponse': '响应无法匹配',
      'error.empty': '译文为空',
      'error.translateFailed': '翻译失败',
      'error.invalidUrl': 'URL 无效',
      'error.audioUpload': '音频上传失败（{0}）',
      'error.sttUnreachable': '无法连接 STT 服务器（{0}）',
      'error.sttNoSession': 'STT 服务器未返回会话 ID',
      'error.sttTooOld': 'STT 服务器过旧 – 请重新启动 stt_server.py（{0}）',

      'test.sample': '你好！你最近怎么样？'
    }

    /* --- weitere Sprachen --- */
  };

  /* Schlüssel, die nach den Hauptblöcken dazugekommen sind. */
  var EXTRA = {
    de: {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Automatisch erkennen',
      'label.speakerColors': 'Sprecherfarben',
      'hint.speakerColors': 'Nur Modelle, die Sprecher-Tags liefern (z. B. Nemotron 3.5 Transcribe). Farben gelten für Sprecher 1–6.',
      'button.resetColors': 'Farben zurücksetzen',
      'status.colorsReset': 'Sprecherfarben zurückgesetzt',
      'label.translationStyle': 'Übersetzungsstil',
      'hint.translationStyle': 'Natürlich erhält Slang und Lachen, neutral bleibt sachlich, strikt und kalt übersetzen wörtlich. Gilt nur für LLM-Modelle, der NMT-Server ignoriert die Einstellung.',
      'option.styleNatural': 'Natürlich (Standard)',
      'option.styleNeutral': 'Neutral',
      'option.styleStrict': 'Strikt (wörtlich)',
      'option.styleCold': 'Kalt (emotionslos)'
    },
    en: {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Detect automatically',
      'label.speakerColors': 'Speaker colours',
      'hint.speakerColors': 'Only models that emit speaker tags (e.g. Nemotron 3.5 Transcribe). Colours apply to speakers 1–6.',
      'button.resetColors': 'Reset colours',
      'status.colorsReset': 'Speaker colours reset',
      'label.translationStyle': 'Translation style',
      'hint.translationStyle': 'Natural keeps slang and laughter, neutral stays matter-of-fact, strict and cold translate literally. LLM models only, the NMT server ignores this.',
      'option.styleNatural': 'Natural (default)',
      'option.styleNeutral': 'Neutral',
      'option.styleStrict': 'Strict (literal)',
      'option.styleCold': 'Cold (emotionless)'
    },
    es: {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Detectar automáticamente',
      'label.speakerColors': 'Colores de hablantes',
      'hint.speakerColors': 'Solo modelos que emiten etiquetas de hablante (p. ej. Nemotron 3.5 Transcribe). Los colores se aplican a los hablantes 1–6.',
      'button.resetColors': 'Restablecer colores',
      'status.colorsReset': 'Colores de hablantes restablecidos',
      'label.translationStyle': 'Estilo de traducción',
      'hint.translationStyle': 'Natural conserva la jerga y las risas, neutro se mantiene objetivo, estricto y frío traducen literalmente. Solo modelos LLM, el servidor NMT ignora esto.',
      'option.styleNatural': 'Natural (predeterminado)',
      'option.styleNeutral': 'Neutral',
      'option.styleStrict': 'Estricto (literal)',
      'option.styleCold': 'Frío (sin emoción)'
    },
    fr: {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Détection automatique',
      'label.speakerColors': 'Couleurs des intervenants',
      'hint.speakerColors': 'Uniquement les modèles qui produisent des étiquettes d’intervenant (p. ex. Nemotron 3.5 Transcribe). Les couleurs s’appliquent aux intervenants 1–6.',
      'button.resetColors': 'Réinitialiser les couleurs',
      'status.colorsReset': 'Couleurs réinitialisées',
      'label.translationStyle': 'Style de traduction',
      'hint.translationStyle': 'Naturel garde l’argot et les rires, neutre reste factuel, strict et froid traduisent littéralement. Modèles LLM uniquement, le serveur NMT ignore ce réglage.',
      'option.styleNatural': 'Naturel (par défaut)',
      'option.styleNeutral': 'Neutre',
      'option.styleStrict': 'Strict (littéral)',
      'option.styleCold': 'Froid (sans émotion)'
    },
    'pt-BR': {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Detectar automaticamente',
      'label.speakerColors': 'Cores dos falantes',
      'hint.speakerColors': 'Apenas modelos que emitem etiquetas de falante (ex.: Nemotron 3.5 Transcribe). As cores valem para os falantes 1–6.',
      'button.resetColors': 'Restaurar cores',
      'status.colorsReset': 'Cores dos falantes restauradas',
      'label.translationStyle': 'Estilo de tradução',
      'hint.translationStyle': 'Natural mantém gírias e risadas, neutro fica objetivo, estrito e frio traduzem literalmente. Somente modelos LLM, o servidor NMT ignora isso.',
      'option.styleNatural': 'Natural (padrão)',
      'option.styleNeutral': 'Neutro',
      'option.styleStrict': 'Estrito (literal)',
      'option.styleCold': 'Frio (sem emoção)'
    },
    ru: {
      'app.title': 'Noodlefish',
      'label.autoDetect': 'Определять автоматически',
      'label.speakerColors': 'Цвета говорящих',
      'hint.speakerColors': 'Только модели с метками говорящих (например, Nemotron 3.5 Transcribe). Цвета применяются к говорящим 1–6.',
      'button.resetColors': 'Сбросить цвета',
      'status.colorsReset': 'Цвета говорящих сброшены',
      'label.translationStyle': 'Стиль перевода',
      'hint.translationStyle': '«Естественный» сохраняет сленг и смех, «нейтральный» остаётся деловым, «строгий» и «холодный» переводят буквально. Только для LLM, сервер NMT это игнорирует.',
      'option.styleNatural': 'Естественный (по умолчанию)',
      'option.styleNeutral': 'Нейтральный',
      'option.styleStrict': 'Строгий (дословный)',
      'option.styleCold': 'Холодный (без эмоций)'
    },
    ja: {
      'app.title': 'Noodlefish',
      'label.autoDetect': '自動判定',
      'label.speakerColors': '話者の色',
      'hint.speakerColors': '話者タグを出力するモデルのみ対応（例: Nemotron 3.5 Transcribe）。色は話者 1〜6 に適用されます。',
      'button.resetColors': '色をリセット',
      'status.colorsReset': '話者の色をリセットしました',
      'label.translationStyle': '翻訳スタイル',
      'hint.translationStyle': '「自然」はスラングと笑いを保ち、「中立」は事実調、「厳格」と「冷淡」は直訳します。LLM のみ有効で、NMT サーバーは無視します。',
      'option.styleNatural': '自然（標準）',
      'option.styleNeutral': '中立',
      'option.styleStrict': '厳格（直訳）',
      'option.styleCold': '冷淡（感情なし）'
    },
    ko: {
      'app.title': 'Noodlefish',
      'label.autoDetect': '자동 감지',
      'label.speakerColors': '화자 색상',
      'hint.speakerColors': '화자 태그를 출력하는 모델만 해당됩니다(예: Nemotron 3.5 Transcribe). 색상은 화자 1~6에 적용됩니다.',
      'button.resetColors': '색상 초기화',
      'status.colorsReset': '화자 색상을 초기화했습니다',
      'label.translationStyle': '번역 스타일',
      'hint.translationStyle': '자연은 속어와 웃음을 유지하고, 중립은 사실적으로, 엄격과 차가움은 직역합니다. LLM 전용이며 NMT 서버는 무시합니다.',
      'option.styleNatural': '자연스럽게 (기본)',
      'option.styleNeutral': '중립',
      'option.styleStrict': '엄격 (직역)',
      'option.styleCold': '차가움 (감정 없음)'
    },
    'zh-CN': {
      'app.title': 'Noodlefish',
      'label.autoDetect': '自动识别',
      'label.speakerColors': '说话人颜色',
      'hint.speakerColors': '仅适用于输出说话人标签的模型（例如 Nemotron 3.5 Transcribe）。颜色对应说话人 1–6。',
      'button.resetColors': '重置颜色',
      'status.colorsReset': '说话人颜色已重置',
      'label.translationStyle': '翻译风格',
      'hint.translationStyle': '自然保留俚语和笑声，中性保持客观，严格和冷淡为直译。仅适用于 LLM 模型，NMT 服务器会忽略此项。',
      'option.styleNatural': '自然（默认）',
      'option.styleNeutral': '中性',
      'option.styleStrict': '严格（直译）',
      'option.styleCold': '冷淡（无感情）'
    }
  };

  Object.keys(EXTRA).forEach(function (code) {
    MESSAGES[code] = Object.assign(MESSAGES[code] || {}, EXTRA[code]);
  });

  var current = 'en';

  function detect() {
    var tag = '';
    try {
      if (typeof browser !== 'undefined' && browser.i18n && browser.i18n.getUILanguage) {
        tag = browser.i18n.getUILanguage() || '';
      }
    } catch (err) {
      /* ignore */
    }
    if (!tag) {
      try {
        var nav = root.navigator;
        tag = (nav && (nav.language || (nav.languages && nav.languages[0]))) || '';
      } catch (err) {
        /* ignore */
      }
    }
    return resolve(tag || 'en');
  }

  function resolve(tag) {
    if (!tag || tag === 'auto') return detect();
    var raw = String(tag);
    if (MESSAGES[raw]) return raw;
    var want = raw.toLowerCase();
    for (var i = 0; i < LOCALES.length; i += 1) {
      if (LOCALES[i].toLowerCase() === want) return LOCALES[i];
    }
    var base = want.split('-')[0];
    for (var j = 0; j < LOCALES.length; j += 1) {
      if (LOCALES[j].toLowerCase().split('-')[0] === base) return LOCALES[j];
    }
    return 'en';
  }

  function format(text, subs) {
    if (!subs) return text;
    return text.replace(/\{(\d+)\}/g, function (match, index) {
      var value = Array.isArray(subs) ? subs[Number(index)] : subs[index];
      return value == null ? match : String(value);
    });
  }

  function t(key, subs) {
    var table = MESSAGES[current] || {};
    var text = table[key];
    if (text == null) text = (MESSAGES.en || {})[key];
    if (text == null) text = key;
    return format(text, subs);
  }

  function setLocale(tag) {
    current = resolve(tag);
    try {
      var doc = root.document;
      if (doc && doc.documentElement) {
        doc.documentElement.lang = current;
        doc.documentElement.dir = /^(ar|he|fa|ur)$/i.test(current) ? 'rtl' : 'ltr';
      }
    } catch (err) {
      /* ignore */
    }
    return current;
  }

  /** Setzt einen Hinweistext mit <code>-Auszeichnung als DOM-Knoten.
   *  Kein innerHTML: der AMO-Linter wertet dynamische Zuweisungen als unsicher. */
  function setHint(el, markup) {
    var text = String(markup == null ? '' : markup);
    var doc = root.document;
    if (!doc || !el || typeof doc.createElement !== 'function' || typeof el.appendChild !== 'function') {
      el.textContent = text.replace(/<[^>]*>/g, '');
      return;
    }
    while (el.firstChild) el.removeChild(el.firstChild);
    var pattern = /<code>([\s\S]*?)<\/code>/gi;
    var last = 0;
    var match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > last) el.appendChild(doc.createTextNode(text.slice(last, match.index)));
      var code = doc.createElement('code');
      code.textContent = match[1];
      el.appendChild(code);
      last = match.index + match[0].length;
    }
    if (last < text.length) el.appendChild(doc.createTextNode(text.slice(last)));
  }

  /** Setzt Texte/Attribute für alle Elemente mit data-i18n* im übergebenen Bereich. */
  function apply(scope) {
    var doc = root.document;
    var start = scope || doc;
    if (!doc || !start || !start.querySelectorAll) return;

    var nodes = start.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-title], [data-i18n-placeholder]');
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      var key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
      var htmlKey = el.getAttribute('data-i18n-html');
      if (htmlKey) setHint(el, t(htmlKey));
      var titleKey = el.getAttribute('data-i18n-title');
      if (titleKey) el.setAttribute('title', t(titleKey));
      var placeholderKey = el.getAttribute('data-i18n-placeholder');
      if (placeholderKey) el.setAttribute('placeholder', t(placeholderKey));
    }

    var titleKey = start.getAttribute && start.getAttribute('data-i18n-title');
    if (titleKey) start.setAttribute('title', t(titleKey));
  }

  function locales() {
    var list = [{ code: 'auto', label: t('option.uiAuto', [NATIVE[detect()]]) }];
    for (var i = 0; i < LOCALES.length; i += 1) {
      list.push({ code: LOCALES[i], label: NATIVE[LOCALES[i]] });
    }
    return list;
  }

  root.YTLTI18n = {
    LOCALES: LOCALES,
    MESSAGES: MESSAGES,
    t: t,
    format: format,
    resolve: resolve,
    detect: detect,
    setLocale: setLocale,
    getLocale: function () {
      return current;
    },
    nativeName: function (code) {
      return NATIVE[code] || code;
    },
    locales: locales,
    apply: apply
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
