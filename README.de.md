<p align="center">
  <img src="logo.png" width="200" alt="Noodlefish">
</p>

# 🐟 Noodlefish – YouTube Live-Chat Übersetzer (lokal)

> 🇬🇧 English: [README.md](README.md)

**Noodlefish** ist eine Firefox-Erweiterung, die YouTube-Live-Chats **vollständig lokal** übersetzt – ohne Cloud, ohne API-Keys,
ohne Telemetrie. Zusätzlich werden eigene Nachrichten vor dem Senden automatisch in die Sprache des
Streams zurückübersetzt, und optional läuft eine **Echtzeit-Untertitelung** des Stream-Audios über einen
lokalen Speech-to-Text-Server.

---

## Schnellstart für absolute Anfänger (Windows)

Kein Vorwissen nötig – sieben kleine Schritte, ein paar Minuten plus der Download.

1. **Python 3.11 oder 3.12** von [python.org](https://www.python.org/downloads/) installieren – beim Setup
   den Haken bei *Add python.exe to PATH* setzen.
2. Auf dieser Seite den grünen Knopf **Code** → **Download ZIP** klicken und den Ordner irgendwo entpacken,
   wo du ihn wiederfindest – zum Beispiel in deinen Dokumenten (`Dokumente\Noodlefish`).
3. In diesem Ordner **`install-models.cmd`** doppelklicken, **1** tippen, Enter. Jetzt werden die Modelle
   geladen (rund 16 GB) – hol dir in der Zeit einen Kaffee ☕, das muss nur einmal laufen.
4. **`setup.cmd`** doppelklicken, **1** tippen, Enter. Es öffnen sich zwei kleine Serverfenster – lass sie
   einfach offen, während du schaust.
5. Erweiterung installieren: auf der Seite des [neuesten Releases](../../releases/latest) bei *Assets*
   `noodlefish-<version>.xpi` herunterladen. In Firefox `about:addons` öffnen, Zahnrad ⚙ →
   **Add-on aus Datei installieren** → die `.xpi` auswählen. (Mit der Developer Edition geht auch das
   unsignierte ZIP – siehe 2.1.)
6. Einen beliebigen YouTube-Livestream öffnen, **F5** drücken und das Noodlefish-Symbol in der Toolbar
   anklicken → **Einstellungen**:
   - **Schnittstelle**: `NMT-Server (NLLB)` – die Basis-URL füllt sich von selbst → **Verbindung testen**
     (sollte grün OK melden).
   - **Sprache im Stream**: z. B. Japanisch · **Zielsprache für mich**: Deutsch.
   - **Live-Untertitel**: Haken bei **Untertitel aktivieren** setzen.
   - **Speichern** klicken.
7. Fertig! Ab jetzt reicht ein Doppelklick auf **`start.cmd`** und ein Neuladen des Streams.

Besseres Chat-Deutsch (Slang, Lachen)? [Ollama](https://ollama.com) installieren, `ollama pull gemma3:4b`
ausführen, in den Einstellungen **Schnittstelle: Ollama** und Modell `gemma3:4b` wählen – dort gibt es
auch den Übersetzungsstil (Natürlich / Neutral / Strikt / Kalt).

Die Doppelklick-Dateien sind für Windows. Auf Linux/macOS laufen die Python-Server wie in 2.2/2.3
beschrieben.

```
┌──────────────── Firefox ────────────────┐        ┌───────────── lokaler Rechner ────────────┐
│ content/youtube.js (alle Frames)        │        │                                          │
│  · liest Live-Chat-Nachrichten          │  HTTP  │  llama.cpp / Ollama / LM Studio          │
│  · fängt Enter im Chat-Eingabefeld ab   │ ─────► │  (LLM-Übersetzung)                       │
│  · zeichnet Stream-Audio auf            │        │  mt_server.py (NLLB-200)                 │
│ background.js                           │        │  (dediziertes Text-zu-Text-Modell)       │
│  · Batch-Übersetzung + Cache + Retry    │        │                                          │
│  · HTTP-Brücke zum STT-Server           │  HTTP  │  stt_server.py (VAD + Job-Queue)         │
│                                         │ ─────► │   ├─ faster-whisper                      │
│                                         │        │   ├─ Qwen3-ASR (transformers/vLLM)       │
│                                         │        │   └─ Nemotron 3.5 Transcribe (HTTP)      │
└─────────────────────────────────────────┘        └──────────────────────────────────────────┘
```

---

## 1. Funktionen

| Funktion | Beschreibung |
| --- | --- |
| **Chat übersetzen** | Jede neue Live-Chat-Nachricht wird in deine Zielsprache übersetzt und unter dem Original eingeblendet (oder ersetzt es). |
| **Eingaben übersetzen** | Du tippst in deiner Sprache, drückst Enter – die Nachricht wird in die Stream-Sprache übersetzt und gesendet. |
| **Live-Untertitel** | Das Stream-Audio wird lokal transkribiert und übersetzt – als **schwebendes Fenster** (frei verschiebbar und skalierbar) oder als Banner über dem Player, auch im Vollbild. Drei STT-Engines zur Wahl: faster-whisper, Qwen3-ASR (mit echtem Streaming) und Nemotron 3.5 Transcribe. |
| **Untertitel-Verlauf** | Die letzten Sätze bleiben stehen und werden nach oben hin blasser – mitlesen statt hinterherhecheln. |
| **Sprecherfarben** | Liefert das Spracherkennungsmodell Sprecher-Tags (z. B. Nemotron 3.5 Transcribe), bekommt jeder Sprecher einen farbigen Balken, ein Kürzel (1–6) und eine eigene Farbe – einstellbar in den Einstellungen. |
| **Schnellzugriff** | Zwei kleine Pill-Schalter in der Chat-Kopfzeile (Fallback: direkt über dem Eingabefeld): Chat- und Senden-Übersetzung mit einem Klick an/aus – sie verdecken das Eingabefeld nicht. |
| **Lokal by design** | Kein Cloud-Dienst, keine Telemetrie, keine Datenweitergabe. Alle Anfragen gehen an `127.0.0.1` bzw. deinen eigenen Server. |
| **Mehrsprachige Oberfläche** | Popup, Einstellungen und Hinweise im Chat gibt es auf Deutsch, Englisch, Spanisch, Französisch, Portugiesisch (BR), Russisch, Japanisch, Koreanisch und Chinesisch – umschaltbar in den Einstellungen, Standard ist die Browsersprache. |

Technische Eigenschaften:

* **Batching** – bis zu 8 Chat-Nachrichten pro Modellaufruf (nummerierte Zeilen), Fallback auf Einzelübersetzung, wenn das Modell die Nummerierung verletzt.
* **LRU-Cache** (4 000 Einträge) – wiederkehrende Phrasen kosten keinen Modellaufruf.
* **Antwort-Bereinigung** – `…`-Blöcke, Code-Fences und Prefixe werden entfernt; Modellausgaben landen ausschließlich via `textContent` im DOM (kein `innerHTML`, kein XSS über Modellausgaben).
* **Audio ohne Zusatzberechtigung** – das Audio wird über `createMediaElementSource()` direkt aus dem `<video>`-Element gelesen (kein `tabCapture`, kein Bildschirm-Teilen). Die Wiedergabe bleibt unverändert.
* **Rechenzentrum-freundlich** – Nachrichten werden erst ab Übersetzungsbedarf erzeugt; nur die letzten 80 Chat-Elemente werden betrachtet.

---

## 2. Installation

Fertige Builds liegen auf der [Releases](../../releases)-Seite: `noodlefish-<version>.xpi` (von Mozilla
signiert, installierbar in jedem Firefox 140+) und `noodlefish-<version>.zip` (unsigniert, für die
Firefox Developer Edition).

### 2.0 Schnellstart (Ein-Klick-Installer + Starter)

Für den normalen Betrieb reichen zwei Doppelklicks – Python 3.11/3.12 muss installiert sein
(Haken bei *Add python.exe to PATH*):

```powershell
install-models.cmd      # legt server\.venv und server\.venv-qwen an, installiert PyTorch (CUDA wenn verfügbar),
                        # Pakete und lädt die Modelle nach %USERPROFILE%\models
setup.cmd               # Analyse + Auswahlmenü: prüft Hardware, PyTorch, Modelle, Ports und startet danach
start.cmd               # startet direkt mit der gespeicherten Auswahl (ohne Menü)
start.cmd -Stop         # beendet beide Server wieder
```

**Modell-Auswahl im Installer** – `install-models.cmd` fragt beim Start, was geladen werden soll
(Enter = Standard):

```text
== Modell-Auswahl
   [1] Standard     NLLB-200-3.3B + Qwen3-ASR-1.7B               (ca. 16 GB, empfohlen)
   [2] Sparsam      NLLB-200-distilled-600M + Qwen3-ASR-0.6B      (ca. 4 GB)
   [3] Nur Text     NLLB-200-3.3B                                 (ca. 13 GB)
   [4] Nur Sprache  Qwen3-ASR-1.7B                                (ca. 3,5 GB)
   [5] CPU-Set      NLLB-600M + faster-whisper large-v3-turbo      (ca. 4 GB)
   [6] Eigene Auswahl (Text- und Sprachmodell einzeln)
   [0] Nichts laden (nur Umgebungen und Pakete)
```

Für Automatik/Skripte: `-NoMenu` überspringt die Abfrage, `-DryRun` zeigt nur, welches Repo nach
welchem Ordner käme (ohne Download, ohne Pakete). Einzelne Modelle gehen weiterhin direkt:
`install-models.cmd -MtModel facebook/nllb-200-1.3B -SkipQwen`.

**Analyse & Auswahlmenü (`setup.cmd`)** – gedacht für genau die Fälle, in denen die Hardware nicht
eindeutig ist (AMD ohne ROCm-Torch, CPU-only, belegte Ports):

```text
== Grafik
   nvidia               NVIDIA GeForce RTX 3090 (24,0 GB)
   PyTorch (.venv)      2.14.1+cu126 - CUDA 12.6 - GPU bereit (NVIDIA GeForce RTX 3090)
== Modelle (C:\Users\…\models)
   NLLB-200-3.3B        vorhanden
   Qwen3-ASR-1.7B       im Hugging-Face-Cache
== Empfehlung
   Geraet               auto
   Backend              qwen3-asr
   CUDA aktiv (NVIDIA GeForce RTX 3090) - Qwen3-ASR nutzt die GPU
```

Menüpunkte: **starten**, Gerät (`auto`/`cuda`/`cpu`), STT-Backend, gesprochene Sprache,
**Modelle/PyTorch installieren** (inkl. Wahl des PyTorch-Index: automatisch, CPU, ROCm, AMD-Nightly),
Server beenden, Analyse neu laden. Die Auswahl landet in `ytlt.config.json` (nicht im Repo) und wird
von `start.cmd` ohne Argumente verwendet; explizite Parameter haben Vorrang.
`setup.ps1 -Analyze` gibt nur die Analyse aus, `-Quick` übernimmt die Empfehlung ohne Nachfragen.

Der Installer ist wiederholbar (lädt nur Fehlendes nach) und kennt Optionen:

| Option | Wirkung |
| --- | --- |
| `-ModelsDir D:\models` | anderer Zielordner für die Gewichte |
| `-Cpu` | PyTorch ohne CUDA (kein NVIDIA-GPU-Treiber nötig) |
| `-Rocm` / `-RocmVersion rocm7.2` | AMD-GPU unter Linux/WSL2 (PyTorch-ROCm-Wheels) |
| `-AmdIndex <URL>` | AMDs Nightly-Index mit Windows-Wheels (experimentell) |
| `-TorchIndex <URL>` | beliebiger eigener PyTorch-Index |
| `-SkipDeps` | nur Modelle laden, Pakete unangetastet lassen |
| `-SkipNllb` / `-SkipQwen` / `-SkipWhisper` | einzelne Modelle auslassen |
| `-WithWhisper` | faster-whisper zusätzlich vorladen |
| `-QwenModel Qwen/Qwen3-ASR-0.6B` | kleinere Spracherkennung |

`start.cmd` kennt zusätzlich `-Device auto|cuda|cpu` (Standard `auto`: CUDA **oder** ROCm, sonst CPU).

Beide Skripte sind reine PowerShell-Dateien (ASCII, PS 5.1-kompatibel) und rufen nur vorhandene
Standardwerkzeuge auf. `start.ps1` prüft zuerst, ob Umgebungen und Modelle da sind, und verweist sonst
auf den Installer. Modelle im Ordner `%USERPROFILE%\models` werden bevorzugt; fehlen sie dort, greift
der Hugging-Face-Cache bzw. das Repo.

### 2.1 Erweiterung laden

**Entwicklermodus (temporär, jeder Firefox ≥ 140):**

1. `about:debugging#/runtime/this-firefox` aufrufen.
2. **Temporäre Erweiterung laden …** → `extension/manifest.json` auswählen.

**Release-ZIP in Firefox Developer Edition (dauerhaft, unsigniert):**

1. `about:config` → `xpinstall.signatures.required` auf `false` setzen.
2. `about:addons` → Zahnrad → **Add-on aus Datei installieren** → `web-ext-artifacts/noodlefish-<version>.zip`
   (bzw. die `noodlefish-<version>.zip` aus dem GitHub-Release) wählen.
3. Dialog bestätigen – die Developer Edition behält die Erweiterung über Neustarts hinweg.

Wichtig beim Bauen des ZIP: Die Einträge brauchen `/` als Pfadtrenner (`ui/popup.html`).
`Compress-Archive` schreibt Backslashes – Firefox findet die eigenen Dateien dann nicht („kann die
Datei … nicht finden“). `build-extension.ps1` macht es richtig.

**Zertifizieren für normales Firefox (AMO):**

1. Konto auf addons.mozilla.org anlegen und API-Schlüssel holen:
   <https://addons.mozilla.org/developers/addon/api/key/>.
2. `sign-extension.cmd` ausführen (oder vorher `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET` setzen).
   Standardkanal ist `unlisted`: Mozilla signiert sofort, die XPI lässt sich in jedem Firefox
   installieren (`about:addons` → Zahnrad → **Add-on aus Datei installieren**).
   `-Channel listed` reicht stattdessen für die öffentliche AMO-Seite ein (Review nötig).
3. Ergebnis: `web-ext-artifacts/noodlefish-<version>.xpi` – lässt sich wie das ZIP an ein Release hängen.

Icons: `extension/icons/icon-*.png` werden aus `logo.png` erzeugt –
```powershell
powershell -ExecutionPolicy Bypass -File make-icons.ps1   # 16, 32, 48, 96, 128 px, transparenter Hintergrund
```
Das Skript schneidet die Bildmarke ohne Wortmarke aus, macht den weißen Hintergrund transparent
(sonst erscheint das Logo in dunklen Themes als weißes Kästchen) und skaliert auf die Icon-Größen.

Nach dem Laden: Symbol in der Toolbar → **Einstellungen** öffnen.

### 2.2 Lokales Übersetzungsmodell bereitstellen

Die Erweiterung kennt drei Schnittstellen. Welche du nutzt, entscheidet nur über Verteilung von Qualität und
Latenz — alle laufen lokal.

**A) llama.cpp (portabel, keine Installation, empfohlen für GPU)**

```powershell
# Release-ZIP entpacken (z. B. llama-bXXXXX-bin-win-cuda-13.5-x64.zip + cudart-…-x64.zip)
llama-server -hf ggml-org/gemma-3-12b-it-GGUF:Q4_K_M --jinja -ngl 99 -c 8192 --port 8080
```

In der Erweiterung: *Schnittstelle → OpenAI-kompatibel*, Basis-URL `http://127.0.0.1:8080`, Modell aus
**Modelle laden**. `-ngl 99` schiebt alle Layer auf die GPU; `--jinja` aktiviert das volle Chat-Template.

**B) Ollama (Modellverwaltung inklusive)**

```powershell
ollama pull gemma3:12b
ollama serve                   # lauscht auf http://127.0.0.1:11434
```

**C) NMT-Server mit NLLB-200 (dediziertes Text-zu-Text-Modell, siehe 3.1)**

```powershell
cd server
.\.venv\Scripts\pip install -r requirements-mt.txt
.\.venv\Scripts\python mt_server.py --model facebook/nllb-200-3.3B --device cuda --dtype float16
```

In der Erweiterung: *Schnittstelle → NMT-Server (NLLB)*, Basis-URL `http://127.0.0.1:8766`.

Danach jeweils **Modelle laden** → Modell auswählen → **Verbindung testen**. Der Test übersetzt
„Hallo! Wie geht es dir?“ und zeigt die Latenz.

### 2.3 Optional: STT-Server für Untertitel

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt          # faster-whisper (Standard)
.\.venv\Scripts\python stt_server.py --backend whisper --model large-v3-turbo --device auto
```

Der Komfortstarter `server\start-all.ps1` startet Übersetzung und Untertitel zusammen und nutzt
standardmäßig **Qwen3-ASR** aus der eigenen Umgebung `.venv-qwen`; `-SttBackend whisper` schaltet auf
faster-whisper aus `.venv` um.

Andere Engines (Details in [Abschnitt 3.3](#33-stt-backends-im-vergleich)):

```powershell
# Qwen3-ASR (Alibaba, 52 Sprachen, natives Streaming mit vLLM)
.\.venv\Scripts\pip install -U "qwen-asr[vllm]"
.\.venv\Scripts\python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B `
    --qwen-engine vllm --qwen-stream

# Nemotron 3.5 Transcribe (NVIDIA, Speech-LLM; separater HTTP-Server nötig)
nemo-speech serve --asr-model models/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4.gguf --port 8080
.\.venv\Scripts\python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080
```

Danach in den Einstellungen **Live-Untertitel aktivieren**. Der Server meldet sich unter
`http://127.0.0.1:8765`; `http://127.0.0.1:8765/health` zeigt Backend, Modell und ob echtes
Streaming aktiv ist. Beim Verbinden blendet die Erweiterung genau diese Angaben kurz ein.

> **Warum HTTP und nicht WebSocket?** Firefox stuft `ws://`-Verbindungen, die eine Erweiterung
> öffnet, grundsätzlich auf `wss://` hoch (Mixed-Content-Upgrade) – der lokale Server bekäme dann
> eine TLS-ClientHello statt eines Handshakes und antwortet mit „Invalid HTTP request“. Reines
> `fetch` auf `http://127.0.0.1` bleibt davon unberührt, deshalb läuft der Audio-Kanal über HTTP.

Ohne YouTube testen (schickt eine WAV-Datei durch die komplette Kette, nur `numpy` nötig):

```powershell
.\.venv-qwen\Scripts\python tests\stt_client.py sample.wav                  # Qwen3-ASR
.\.venv\Scripts\python tests\stt_client.py sample.wav http://127.0.0.1:8765 ja
```

---

## 3. Modellempfehlungen (Open Source, lokal)

### 3.1 Übersetzung (Chat + Untertitel)

Entscheidend sind **Latenz pro Kurznachricht** und **Sprachabdeckung**. Für Chat-Text schlagen
moderne Instruct-LLMs klassische NMT-Modelle (NLLB-200, M2M-100), weil sie Slang, Ironie und
Kontext besser treffen.

| Modell | Größe (Q4) | Stärken | Einsatz |
| --- | --- | --- | --- |
| **`gemma3:12b`** | ≈ 8,1 GB | 140+ Sprachen, sehr robust, keine Denk-Tokens → minimale Latenz | GPU mit ≥ 10 GB (passt auf eine 3090 komplett) |
| **`gemma3:4b`** *(Standard in der Erweiterung)* | ≈ 3,3 GB | gleiche Sprachabdeckung, sehr schnell | CPU mit 8+ Kernen, kleine GPU |
| **`qwen3:4b`** (`think:false`) | ≈ 2,5 GB | 100+ Sprachen, extrem gut bei Slang/Kontext | GPU oder starke CPU |
| **`translategemma:4b`** | ≈ 2,5 GB | auf Übersetzung spezialisierte Gemma-3-Variante, 55 Sprachen | wenn in deiner Ollama-Version verfügbar – meist beste Qualität pro GB |
| **`qwen3:8b`** / **`gemma3:12b`** | ≈ 5 / 8 GB | deutlich besser bei JP/KO/ZH/AR/HI und langen Sätzen | GPU mit 8–12 GB VRAM |
| **`hunyuan-mt:7b`** | ≈ 5 GB | spezialisiertes MT-Modell (WMT-Spitze) | GPU, Qualität vor Latenz |
| **`facebook/nllb-200-3.3B`** | 3,3 B (fp16 ≈ 6,6 GB) | 200 Sprachen, deterministisch, kein Prompt nötig, echte Batch-Inferenz | NMT-Server, sehr viele kurze Chat-Zeilen |

> Die Erweiterung deaktiviert bei Ollama automatisch den Denkmodus (`think: false`) und setzt
> `keep_alive` (Standard `30m`), damit das Modell im RAM bleibt – das ist für Live-Chats der größte
> Latenzhebel.

#### NLLB-200-3.3B im Detail

NLLB ist kein Chat-Modell, sondern ein klassischer Encoder-Decoder-Übersetzer. Für Live-Chats ist das ein
Vorteil: keine Prompt-Formatierung, keine Nummerierungsfehler, kein Halluzinieren, und ein Batch kann
zweistellig viele Zeilen gleichzeitig übersetzen.

```powershell
cd server
.\.venv\Scripts\pip install -r requirements-mt.txt
.\.venv\Scripts\python mt_server.py `
    --model facebook/nllb-200-3.3B --device cuda --dtype float16 `
    --batch-size 16 --beams 4 --default-source eng_Latn
```

* Sprachcodes: Die Erweiterung sendet ISO-Codes (`ja`, `de`, `zh-TW`); der Server bildet sie auf
  FLORES-200 ab (`jpn_Jpan`, `deu_Latn`, `zho_Hant`) — siehe `server/nllb_languages.py`.
* **Quellsprache fest einstellen.** Bei `auto` nutzt der Server `langdetect` (falls installiert); für
  Japanisch ist `ja` als *Sprache im Stream* deutlich zuverlässiger als jede Erkennung auf kurzen Zeilen.
* `--beams 1` halbiert die Latenz bei etwas schlechterer Qualität; `--batch-size` bestimmt, wie viele
  Chat-Zeilen pro Modellaufruf übersetzt werden.
* Die Wechselwirkung mit der Zielsprache bleibt wie gehabt: eingehend `Sprache im Stream → Zielsprache für
  mich`, ausgehend `Zielsprache im Chat`.
* NLLB liefert keine Sprachausgabe und keine Zeitstempel; für Untertitel bleibt der STT-Server zuständig.

**Lokale Gewichte statt Hugging-Face-Cache.** Das fp32-Checkpoint ist ~16,7 GB groß; wer es nicht im
Cache (`%USERPROFILE%\.cache\huggingface`) haben will, lädt die Dateien einmal in einen eigenen Ordner
und übergibt den Pfad:

```powershell
.\.venv\Scripts\python mt_server.py --model C:\models\nllb-200-3.3B --device cuda --dtype float16
```

Beim Laden wird auf float16 umgerechnet (~6,6 GB VRAM), die Dateien auf der Platte bleiben fp32.

**Alles auf einmal starten** (NMT + Untertitel in eigenen Fenstern, inkl. Bereitschaftsprüfung):

```powershell
# Standard: NLLB-Übersetzung + Qwen3-ASR-Untertitel (aus .venv-qwen)
powershell -ExecutionPolicy Bypass -File server\start-all.ps1

# Untertitel mit faster-whisper statt Qwen3-ASR
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend whisper

# Nur Untertitel (kein NMT-Server), Sprache fest auf Japanisch
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoTranslate -Language ja

# Nur Übersetzung
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoSubs

# Nemotron 3.5 Transcribe über einen bereits laufenden Server
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron `
    -NemotronUrl http://127.0.0.1:8080
```

Der Pfad zu den NLLB-Gewichten wird automatisch als `%USERPROFILE%\models\<repo-name>` gesucht und
sonst über `-NllbPath` gesetzt. Anderes Text-Modell beim Start:

```powershell
start.cmd -MtModel facebook/nllb-200-distilled-600M   # kleiner und schneller
```

Weitere Schalter: `-WhisperModel`, `-QwenModel` (z. B. `Qwen/Qwen3-ASR-0.6B`),
`-QwenDeviceMap`, `-QwenDtype`, `-NemotronModel`.

**Lizenz-Hinweis:** `facebook/nllb-200-3.3B` steht unter **CC-BY-NC-4.0** – privat und für nicht-kommerzielle
Projekte frei, gewerblich nicht. Wer kommerziell übersetzen will, nimmt ein permissiv lizenziertes Seq2Seq-Modell
und stellt das Sprachschema um:

```powershell
# facebook/m2m100_418M (MIT) oder ein OPUS-MT-Modell (CC-BY-4.0)
.\.venv\Scripts\python mt_server.py --model facebook/m2m100_418M --language-scheme iso --device cuda
```

`--language-scheme iso` übergibt ISO-Codes (`ja`, `de`) direkt an den Tokenizer; `flores` (Standard) bildet sie
auf `jpn_Jpan` & Co. ab. Die Erweiterung bleibt in beiden Fällen unverändert.

### 3.2 Speech-to-Text (Untertitel)

| Modell | Parameter | Stärken | Einsatz |
| --- | --- | --- | --- |
| **`large-v3-turbo`** *(Whisper, Standard)* | 809 M | bestes Qualität/Latenz-Verhältnis, ~8× schneller als `large-v3` bei nahezu gleicher Genauigkeit, 99 Sprachen | GPU (≥ 4 GB VRAM) oder starke CPU mit `int8` |
| **`Qwen3-ASR-0.6B`** | 600 M | 30 Sprachen + 22 chinesische Dialekte, Sprach-ID, Musik/Gesang, Streaming mit vLLM | Live-Untertitel mit wenig VRAM, auch Sologesang |
| **`Qwen3-ASR-1.7B`** | 1,7 B | State-of-the-Art unter den offenen ASR-Modellen (Herstellerangabe), robust bei Akzenten/Störgeräuschen | GPU mit ≥ 6 GB, beste Qualität pro Rechenzeit |
| **`Nemotron-3.5-Transcribe-30B-A4B`** | 30 B MoE / ~4,3 B aktiv | 4,71 % WER (EN) bzw. 4,62 % (multilingual) auf den Open-ASR-Leaderboards, 40 Sprachen, Sprecher-Zuordnung, Wort-Zeitstempel, Stil per Instruktion | starke GPU/Server; wenn Qualität und Sprechertrennung zählen |
| **`distil-large-v3`** | 756 M | ~6× schneller als `large-v3`, sehr genau – aber nur Englisch | englische Streams |
| **`parakeet-tdt-0.6b-v3`** | 600 M | Top-Genauigkeit und -Tempo für 25 europäische Sprachen (NeMo-Toolchain nötig) | maximale Effizienz auf GPU |
| **`small`** / **`medium`** | 244 M / 769 M | genügsam, CPU-tauglich | Hardware ohne GPU |
| **Streaming-Zipformer (`sherpa-onnx`)** | ~70–200 M | echte inkrementelle Erkennung mit < 300 ms Latenz | Wenn Latenz wichtiger ist als letzte Genauigkeit |

Effizienz-Tipps:

```powershell
# GPU, wenig VRAM
python stt_server.py --model large-v3-turbo --device cuda --compute-type int8_float16

# nur CPU
python stt_server.py --model small --device cpu --compute-type int8 --cpu-threads 8

# Fachbegriffe/Namen stabilisieren
python stt_server.py --initial-prompt "Namen, Fachbegriffe, Produktnamen, ..."
```

### 3.3 STT-Backends im Vergleich

Der Server wählt das Backend mit `--backend`; die Erweiterung bleibt unverändert und zeigt beim
Verbinden Backend, Modell und Streaming-Status an.

| Backend | Modell-Quelle | Latenz | Streaming | Zusatzaufwand |
| --- | --- | --- | --- | --- |
| `whisper` | faster-whisper (lokale CTranslate2-Gewichte) | niedrig | Segmentweise (VAD) | keiner, ein `pip install` |
| `qwen3-asr` | `qwen-asr` (transformers oder vLLM) | sehr niedrig | **echtes** Streaming mit `--qwen-stream` (vLLM) | `qwen-asr[vllm]`, GPU empfohlen |
| `nemotron` | HTTP: NeMo-Speech.cpp, vLLM oder NIM | mittel–hoch | nein (Speech-LLM liefert komplette Aufnahmen) | separater Server-Prozess |

#### Qwen3-ASR

[Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR) (Apache-2.0) erkennt Sprache und Inhalt in einem
Durchlauf, inklusive Sprach-ID. Die Streaming-API ist der einzige Weg zu wirklich tokenweisen
Zwischenergebnissen ohne Neuberechnung des ganzen Segments.

```powershell
# Installation (vLLM-Variante bringt Streaming mit)
pip install -U "qwen-asr[vllm]"
pip install -U flash-attn --no-build-isolation      # optional, CUDA

# 1.7B, bestes Ergebnis, Streaming aktiv
python stt_server.py --backend qwen3-asr `
    --qwen-model Qwen/Qwen3-ASR-1.7B --qwen-engine vllm --qwen-stream

# 0.6B, sparsam, ohne vLLM (transformers), segmentweise
python stt_server.py --backend qwen3-asr `
    --qwen-model Qwen/Qwen3-ASR-0.6B --qwen-engine transformers --qwen-device-map cuda:0
```

Wichtige Flags: `--qwen-stream-chunk-sec 2.0` (Chunkgröße der Streaming-Engine),
`--qwen-unfixed-chunks`/`--qwen-unfixed-tokens` (wie viel Kontext am Segmentende noch korrigiert
werden darf), `--qwen-max-new-tokens` (Budget für lange Segmente), `--qwen-attn flash_attention_2`.

Hinweise:

* Streaming gibt es **nur** mit `--qwen-engine vllm`. Wird `--qwen-stream` mit `transformers`
  kombiniert, schaltet der Server Streaming mit einer Warnung ab.
* Unter nativem Windows läuft praktisch nur die `transformers`-Engine (vLLM braucht Linux/WSL2).
  `/health` meldet dann `"streaming":false, "partials":true`. Das heißt **nicht**, dass keine
  Zwischenergebnisse kommen – `streaming` beschreibt nur Qwens tokenweise API
  (`init_streaming_state`/`streaming_transcribe`), die laut Paket ausschließlich mit vLLM existiert.
  Der Server rechnet stattdessen das wachsende Segment alle `--partial-ms` neu und schickt das
  Ergebnis als `partial`; die Erweiterung ersetzt die Zeile, sodass der Untertitel mitwächst.

  Gemessen auf einer RTX 3090 (1.7B, transformers, 11-Sekunden-Sprachprobe, `tests/stt_client.py --realtime`):

  | Ereignis | Zeitpunkt |
  | --- | --- |
  | erstes `partial` | ≈ 1,6 s nach Sprechbeginn |
  | Abstand der `partial`s | ≈ 1,1 s |
  | `final` nach Sprechpause (`--silence-ms 500`) | ≈ 1,0 s nach Segmentende |

  Feinjustierung: `--silence-ms 350` liefert Finals früher (kürzere Segmente, mehr Zeilen),
  `--partial-ms 400` engmaschigere Zwischenstände – gemessen dann ≈ 0,65 s Abstand (statt 1,1 s)
  und ≈ 0,7 s bis zum Final. Sinnvoll nur, solange die Inferenz unter dem Takt bleibt. Im Starter
  heißen die Schalter `-SilenceMs` und `-PartialMs`. Echtes Token-Streaming gibt es nur mit vLLM
  unter WSL2; der Gewinn gegenüber ~0,65 s Aktualisierung ist bei Untertiteln klein.
* Sprachcodes werden auf die Qwen-Namen abgebildet (`de` → `German`, `zh-TW` → `Chinese`);
  unbekannte Codes fallen auf automatische Erkennung zurück.
* Ohne GPU ist die `transformers`-Engine mit `--qwen-device-map cpu` und `--qwen-dtype float32`
  lauffähig, aber für Live-Untertitel zu langsam.
* **Eigene Umgebung nötig:** `qwen-asr` pinnt `transformers==4.57.x` und zieht Gradio, Pandas und
  Numba mit. In derselben Umgebung wie der NMT-Server (transformers 5.x) bricht das die
  NLLB-Installation. Deshalb:

  ```powershell
  python -m venv .venv-qwen
  .\.venv-qwen\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu126
  .\.venv-qwen\Scripts\pip install -U qwen-asr
  .\.venv-qwen\Scripts\pip install webrtcvad-wheels websockets   # VAD + optionaler WS-Testpfad
  .\.venv-qwen\Scripts\python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B
  ```

  Der erste Start lädt das Modell (~3,4 GB für 1.7B). Hängt der Download bei 0 Byte, hilft
  `set HF_HUB_DISABLE_XET=1` – der Xet-Transport ist auf manchen Windows-Setups blockiert.

#### Nemotron 3.5 Transcribe

[Nemotron 3.5 Transcribe](https://research.nvidia.com/labs/nemotron/NVIDIA-Nemotron-3.5-Transcribe/)
(OpenMDW-1.1) ist ein Speech-LLM: Es transkribiert komplette Aufnahmen bis einer Stunde, kann
Sprecher zuordnen, Wort-Zeitstempel liefern und den Stil per natürlicher Sprache steuern.
**Streaming unterstützt es nicht** – der Server meldet für SALM-Modelle ausdrücklich
`streaming_unsupported`. Der lokale STT-Server schneidet deshalb weiterhin per VAD in Segmente und
schickt diese einzeln an den Nemotron-Server.

```powershell
# Variante A: NeMo-Speech.cpp (GGUF, lokal, auch CPU/kleine GPUs)
nemo-speech serve --asr-model models/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4.gguf --port 8080

# Variante B: vLLM / NIM mit FP8- oder BF16-Checkpoint
#   siehe NVIDIA-Dokumentation; Endpunkt ist /v1/chat/completions

# Client-Seite
python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080 `
    --nemotron-model salm
```

**Transkriptionsstil steuern** – die Instruktion ist das eigentliche Qualitätsmerkmal dieses
Modells (Sprachmodell statt reiner Akustik):

```powershell
# Namen und Fachbegriffe richtig schreiben
--nemotron-instruction "Transcribe with punctuation and capitalization. Context terms: CUDA, TensorRT, NVLink."

# Gesprochenes wörtlich, inklusive Füllwörter
--nemotron-instruction "Audio transcription. Language: as spoken. Wording: verbatim, including fillers and repetitions. Formatting: punctuation and capitalization. Output: transcript only."

# Sprecher-Tags (ohne Zeitstempel-Anfrage)
--nemotron-instruction "Transcribe this audio with punctuation and capitalization. Include all spoken words and verbal fillers. Put speaker tags <spk:0> <spk:1> <spk:2> <spk:3> on the transcription."
```

Weitere Flags: `--nemotron-mode transcriptions` nutzt `POST /v1/audio/transcriptions`
(multipart WAV) statt Chat-Completions, `--nemotron-api-key` setzt einen Bearer-Token,
`--nemotron-timeout` das HTTP-Zeitlimit.

**Sprecherkennung (Sprecherfarben):** mit `--nemotron-speakers` hängt der Server die Tag-Instruktion
automatisch an (falls du keine eigene `--nemotron-instruction` gesetzt hast), entfernt die Tags aus dem
Untertiteltext und liefert die Nummer als Feld `speaker` (1-basiert, `<spk:0>` → Sprecher 1):

```powershell
python stt_server.py --backend nemotron --nemotron-speakers --nemotron-url http://127.0.0.1:8080
```

Im Untertitel bekommt jede Sprecherzeile dann links einen farbigen Balken und ein Kürzel (`1`…`6`);
die Farben stellst du in den Einstellungen unter **Sprecherfarben** ein (Zurücksetzen-Knopf inklusive).
Der Server meldet die Fähigkeit in `/health` und im `ready`-Ereignis als `"speakerTags": true`.

### 3.4 Hardware: NVIDIA (CUDA), AMD (ROCm) und CPU

`start.cmd` bzw. `start-all.ps1` fragen PyTorch in der jeweiligen Umgebung, ob eine GPU nutzbar ist
(`-Device auto`, Standard). ROCm meldet sich in PyTorch genauso wie CUDA – deshalb funktioniert
derselbe Aufruf auf beiden Welten. `-Device cpu` erzwingt CPU, `-Device cuda` erzwingt GPU.

| Komponente | NVIDIA (CUDA) | AMD (ROCm) | Reine CPU |
| --- | --- | --- | --- |
| **NMT/NLLB** (`mt_server.py`, PyTorch) | ✅ | ✅ Linux/WSL2 mit ROCm-PyTorch; Windows nur mit AMD-Nightly-Wheels | ✅ (float32, ~5–15× langsamer) |
| **Qwen3-ASR** (`--qwen-engine transformers`, PyTorch) | ✅ bfloat16 | ✅ bfloat16 (gfx9/gfx10/gfx11) | ⚠️ nur mit float32 und deutlich langsamer |
| **faster-whisper** (CTranslate2) | ✅ CUDA | ❌ **kein ROCm** – CTranslate2 kennt nur CUDA und CPU | ✅ `int8` ist brauchbar |
| **Nemotron** (externer Server) | ✅ vLLM/NIM | ✅ vLLM-ROCm unter Linux | ✅ NeMo-Speech.cpp |
| Chat-Übersetzung über **llama.cpp** | ✅ CUDA | ✅ HIP/Vulkan-Builds (auch Windows) | ✅ |

**Installation mit AMD-GPU**

```powershell
# Linux / WSL2 mit ROCm-Treiber: PyTorch mit ROCm-Wheels (offizieller Index)
install-models.cmd -Rocm                 # Index https://download.pytorch.org/whl/rocm7.0
install-models.cmd -Rocm -RocmVersion rocm7.2

# Windows: PyTorch liefert keine ROCm-Wheels für Windows. Zwei Wege:
#   a) CPU-Betrieb (Standard, wenn keine NVIDIA-GPU gefunden wird)
#   b) AMDs Nightly-Index mit Windows-Wheels (experimentell, pro GPU-Familie)
install-models.cmd -AmdIndex https://rocm.nightlies.amd.com/v2/gfx110X-dgpu/
#   Familien: https://rocm.nightlies.amd.com/v2/ (gfx110X-dgpu = RX 7000, gfx1151 = Strix Halo, ...)

# Notausgang: beliebiger eigener Index
install-models.cmd -TorchIndex https://download.pytorch.org/whl/rocm7.0
```

Ohne `-Rocm`/`-AmdIndex` bleibt der Installer auf der sicheren Seite: NVIDIA → CUDA 12.6, AMD unter
Windows → CPU (mit Hinweis), sonst CPU. Für Untertitel auf einer AMD-Karte ist **Qwen3-ASR** die
richtige Wahl (PyTorch), nicht faster-whisper (CTranslate2).

Hinweise:

* **Zwischenergebnisse sind standardmäßig aus.** Jedes Teilsegment wäre ein vollständiger Aufruf
  des 30B-Modells. Mit `--nemotron-partials` lassen sie sich erzwingen (teuer).
* Ein Segment darf laut Server 20 ms bis 1 Stunde lang sein; der VAD liefert ≤ 12 s.
* Für „wer hat was gesagt“ im Live-Chat eigene Sprecher-Tags in der Instruktion anfordern; die
  Zeitstempel-/Sprecher-Optionen von `/v1/chat/completions` sind auf komplette Aufnahmen ausgelegt.
* Ohne laufenden Server antwortet der STT-Server beim Start mit einer klaren Meldung, und die
  Untertitel zeigen den Fehler an, statt still zu bleiben.

---

## 4. Bedienung

**Chat:** Nachrichten erscheinen mit Übersetzung darunter (blauer Balken). Über die Pill in der
Chat-Kopfzeile lässt sich das Umschalten; in den Einstellungen gibt es zusätzlich „Nur Übersetzung anzeigen“.

**Senden:** Ins Chat-Feld tippen → **Enter**. Ablauf:

1. Der Text wird in die eingestellte Chat-Sprache übersetzt.
2. Er wird ins Eingabefeld geschrieben (über ein echtes `paste`-Ereignis, damit YouTube seinen
   internen Feldwert – und damit den Senden-Button – mitzieht) und – wenn *„Nach der Übersetzung
   direkt senden“* aktiv ist – automatisch abgeschickt; alternativ das Senden-Icon benutzen.
3. Klappt das Abschicken nicht, bleibt der übersetzte Text stehen: ein zweites Enter sendet ihn
   (er wird nicht erneut übersetzt). Ein Hinweis-Badge nennt die fehlgeschlagene Stufe.
4. Ist die Übersetzung fehlgeschlagen oder nimmt das Feld den Text nicht an, steht dein Original
   wieder im Feld und du entscheidest selbst.

**Übersetzungsstil:** In den Einstellungen (Bereich *Lokales Modell*) steht, wie frei das LLM
formulieren darf – jede Stufe hat einen eigenen Cache, ein Wechsel wirkt sofort:

* **Natürlich** (Standard) – Ton, Höflichkeitsstufe, Slang und Lachen bleiben erhalten („草" → „lol").
* **Neutral** – sachlich und flüssig, ohne Slang- oder Emotionseinlagen.
* **Strikt** – wörtlich und so nah wie möglich am Original, auch bei Lachen und Füllwörtern.
* **Kalt** – wörtlich und emotionslos, wie eine Maschinenübersetzung.

Der Stil gilt nur für LLM-Provider (Ollama, OpenAI-kompatibel); der NMT-Server (NLLB/M2M) ignoriert ihn.

**Untertitel:** Zwei Darstellungen, umschaltbar in den Einstellungen:

* **Schwebendes Fenster** (Standard): eine kleine Bubble mit Kopfzeile. Am Kopf ziehen verschiebt sie,
  unten rechts lässt sie sich skalieren, Doppelklick auf den Kopf setzt die Position zurück. Position
  und Größe landen in `settings.sttWindow` und gelten für alle Streams; bei geänderter Fenstergröße
  wird sie automatisch wieder ins Bild geholt (mindestens 56 px bleiben greifbar).
* **Banner**: klassisch oben oder unten über dem Player.

In beiden Fällen bleiben die letzten Zeilen als Verlauf stehen (Standard 5, einstellbar 1–9):
neueste Zeile unten und voll deckend, ältere werden blasser. Übersetzt groß, Original optional klein
darunter. Zwischenergebnisse laufen in die offene Zeile und werden nach ~0,4 s übersetzt; das
Endergebnis schließt sie ab. Ohne neue Untertitel verschwindet das Overlay nach 20 s (einstellbar,
`0` = nie).

---

## 5. Projektstruktur

```
extension/
  manifest.json          Manifest V3 (Firefox, Event-Page)
  background.js          Provider-Anbindung, Batch-Übersetzung, Cache, STT-HTTP-Brücke
  shared/i18n.js         Übersetzungskatalog der Oberfläche (9 Sprachen) + Text-Helfer
  shared/languages.js    Sprachkatalog (Anzeigenamen + Prompt-Namen)
  shared/subtitle-history.js  Untertitel-Verlauf (reine Datenstruktur)
  shared/subtitle-view.js     Rendert die Verlaufszeilen
  shared/floating-window.js   Geometrie des schwebenden Fensters (Verschieben/Skalieren)
  content/youtube.js     Chat-Übersetzung, Senden-Interception, Audio-Aufnahme, Untertitel
  styles/chat.css        Stile für Übersetzungen, Pill, Badge, Untertitel
  ui/options.html|js     Einstellungen inkl. Verbindungstest, Modellliste, Oberflächensprache
  ui/popup.html|js       Schnellzugriff
  icons/icon-*.png       aus logo.png erzeugt (make-icons.ps1)
server/
  stt_server.py          STT-Hub: VAD, Segmentierung, Job-Queue, HTTP- und WS-Transport
  mt_server.py           NMT-Server (NLLB-200) mit /translate und /health
  download_models.py     lädt NLLB / Qwen3-ASR / faster-whisper in einen Zielordner
  nllb_languages.py      ISO-639-1 -> FLORES-200
  backends/base.py       Backend-Schnittstelle (Segment- und Streaming-Pfad)
  backends/whisper_backend.py     faster-whisper
  backends/qwen3_asr_backend.py   Qwen3-ASR (transformers/vLLM, natives Streaming)
  backends/nemotron_backend.py    Nemotron 3.5 Transcribe (HTTP: NeMo-Speech.cpp/vLLM/NIM)
  tests/                 unittest-Suite (Backends, MT-Server, beide Pipeline-Pfade)
  tests/stt_client.py    manueller HTTP-Client fuer WAV-Dateien
  requirements.txt
  requirements-qwen3-asr.txt
  requirements-mt.txt
tests/                    Node-Tests der Erweiterung (STT-Brücke, Verlauf, Rendering, Sprachen)
logo.png                  Logo-Vorlage (Icon-Erzeugung)
make-icons.ps1            erzeugt extension/icons/icon-*.png aus logo.png
install-models.ps1        Ein-Klick-Installer (Umgebungen, Pakete, Modelle)
install-models.cmd        Doppelklick-Wrapper dafür
setup.ps1                 Analyse + Auswahlmenü, schreibt ytlt.config.json
setup.cmd                 Doppelklick-Wrapper dafür
start.ps1                 Schnellstart (prüft Installation, startet Server, -Stop beendet sie)
start.cmd                 Doppelklick-Wrapper dafür
build-extension.ps1       baut das installierbare ZIP nach web-ext-artifacts/
sign-extension.ps1        signiert die Erweiterung bei addons.mozilla.org (web-ext sign)
sign-extension.cmd        Doppelklick-Wrapper dafür
```

### Oberflächensprachen erweitern

Alle sichtbaren Texte liegen in `extension/shared/i18n.js` unter einem Schlüssel pro Sprache.
Eine neue Sprache ergänzen:

1. Block in `MESSAGES` hinzufügen (alle Schlüssel des `de`-Blocks) und den Code in `LOCALES` eintragen.
2. Anzeigenamen in `NATIVE` eintragen (erscheint in der Auswahlliste).
3. `node --test tests\\i18n.test.mjs` prüfen – der Test meldet fehlende oder zusätzliche Schlüssel,
   leere Texte und abweichende Platzhalter.

Sprachnamen in Auswahllisten kommen aus `Intl.DisplayNames`, müssen also nicht übersetzt werden.

Tests laufen ohne Modellgewichte:

```powershell
python -m unittest discover -s server/tests      # Server: Backends, Transporte, Pipeline
node --test tests\*.test.mjs                     # Erweiterung: Brücke, Verlauf, Rendering
```

### Protokoll zum STT-Server (HTTP)

| Richtung | Endpunkt / Inhalt |
| --- | --- |
| Client → Server | `POST /session` → `{"id":"…","type":"ready","backend":"qwen3-asr","model":"Qwen/Qwen3-ASR-1.7B","streaming":false,"sampleRate":16000}` |
| Client → Server | `POST /session/{id}/audio` – Body: rohe PCM-Bytes (s16le, mono, 16 kHz), ca. 240 ms pro Aufruf |
| Client → Server | `POST /session/{id}/config` – `{"language":"ja"}` |
| Client → Server | `POST /session/{id}/flush` – laufendes Segment abschließen |
| Client → Server | `GET /session/{id}/events?since=N&wait=10` – Long-Poll → `{"events":[…],"next":M}` |
| Client → Server | `DELETE /session/{id}` – beendet die Session (läuft sonst nach 90 s ohne Audio ab) |
| Server → Client | Ereignisse wie bisher: `{"type":"partial","text":"…","lang":"ja"}`, `{"type":"final","text":"…","lang":"ja","duration":2.4}`, `{"type":"error","message":"…"}`. Bei erkannter Sprecherkennung zusätzlich `"speaker": 2` (1-basiert) |

Der WebSocket-Pfad `ws://127.0.0.1:8765/stream` bleibt für eigene Testclients bestehen (gleiche
JSON-Nachrichten wie zuvor), wird von der Erweiterung aber nicht mehr genutzt.

### Protokoll zum NMT-Server

| Richtung | Nachricht |
| --- | --- |
| Client → Server | `{"texts":["…"],"source":"ja","target":"de"}` (Codes als ISO-639-1 oder FLORES-200) |
| Server → Client | `{"translations":["…"],"source":"jpn_Jpan","target":"deu_Latn","ms":42}` |
| Server → Client | `{"ok":true,"model":"facebook/nllb-200-3.3B","device":"cuda","languages":202}` (`GET /health`) |

Leere Zeilen werden positionsgetreu durchgereicht, nicht an das Modell geschickt und nicht als Fehler gezählt.

---

## 6. Datenschutz

* Alle Übersetzungsanfragen gehen an die von dir konfigurierte URL – standardmäßig `http://127.0.0.1:11434`.
* Für Ziele außerhalb von `localhost`/`127.0.0.1` fragt die Erweiterung **explizit** eine Host-Berechtigung ab (optional, jederzeit entziehbar).
* Es werden keine Analysedaten erhoben; `data_collection_permissions.required = ["none"]`.
* Audio wird nur übertragen, solange die Untertitel aktiv sind, und ausschließlich an deinen lokalen STT-Server.

---

## 7. Fehlersuche

| Symptom | Ursache / Lösung |
| --- | --- |
| „Übersetzung fehlgeschlagen“ an allen Nachrichten | Modell nicht geladen oder Basis-URL falsch. In den Einstellungen **Verbindung testen**. Bei Ollama: `ollama ps` prüfen. |
| Erste Antwort dauert 10–30 s | Modell wird erst geladen. `keep_alive` hochsetzen (`2h`) oder Modell vorher einmal ansprechen. |
| `Provider HTTP 404` | Bei Ollama muss die URL auf `/api/chat` zeigen (macht die Erweiterung automatisch), bei OpenAI-kompatiblen Servern auf `/v1/chat/completions`. Falsche *Schnittstelle* gewählt? |
| Senden landet als Original | Die Erweiterung konnte den Senden-Button nicht auslösen – zweites Enter sendet den bereits übersetzten Text (er wird nicht neu übersetzt). |
| „NMT HTTP 503“ | `mt_server.py` läuft noch nicht oder das Modell ist nicht geladen. `http://127.0.0.1:8766/health` prüfen. |
| „Unbekannte Zielsprache“ | Der Code hat keine FLORES-Entsprechung. Verfügbare Codes: `python -c "from nllb_languages import supported_iso_codes; print(supported_iso_codes())"` im `server`-Ordner. |
| NLLB übersetzt Japanisch falsch/leer | Quellsprache in den Einstellungen fest auf `ja` setzen; `auto` rät bei kurzen Zeilen oft daneben. |
| „STT nicht verfügbar: …“ | STT-Server läuft nicht oder `sttUrl` ist falsch. `http://127.0.0.1:8765/health` im Browser prüfen. |
| „STT-Server ist zu alt – bitte stt_server.py neu starten“ | Der Serverprozess läuft noch mit einer Version ohne `/session`-Endpunkte. Serverfenster schließen und neu starten. |
| Overlay bleibt bei „Verbinde mit lokalem STT-Server …“ | Antworten des Servers erreichen das Content-Script nicht. In der Browser-Konsole prüfen, ob `[YTLT]`-Fehler stehen; Erweiterung neu laden (die Brücke läuft über den Port, nicht über `tabs.sendMessage`). |
| Server-Log voll mit `Invalid HTTP request received` | Es kommt eine TLS-ClientHello an: eine `ws://`-Verbindung wurde auf `wss://` hochgestuft. Die Erweiterung ab 1.3.0 nutzt HTTP; alte Versionen oder eigene Skripte auf `http://…` umstellen. |
| `qwen-asr fehlt` beim Start | `pip install -U "qwen-asr[vllm]"` (Streaming) bzw. `pip install -U qwen-asr` (transformers) im venv des Servers. |
| Qwen3-ASR startet mit `CUDA out of memory` | `--qwen-engine transformers --qwen-device-map cpu --qwen-dtype float32` oder das 0.6B-Modell verwenden. |
| `Streaming ist nur mit der vLLM-Engine verfügbar` | `--qwen-stream` nur zusammen mit `--qwen-engine vllm` sinnvoll; ohne vLLM läuft die Erkennung segmentweise. |
| `Server … antwortet nicht` (Nemotron) | Nemotron-Server starten: `nemo-speech serve --asr-model <gguf> --port 8080`, dann `--nemotron-url` prüfen. |
| Nemotron liefert leere Untertitel | Instruktion prüfen (eine Aufgabe pro Instruktion) und `--language` setzen – kurze oder seltene Sprachen werden sonst falsch erkannt. |
| Nemotron-Untertitel hängen hinterher | Zwischenergebnisse sind absichtlich aus. `--nemotron-partials` nur mit ausreichend GPU-Leistung aktivieren. |
| Untertitel kommen verzögert | `--silence-ms` senken (z. B. 350) und `--partial-ms` senken; auf GPU `--compute-type float16` nutzen. |
| Untertitel fehlen im Vollbild | Sollte automatisch funktionieren (Overlay wandert ins Vollbild-Element). Bei sehr alten Firefox-Versionen Seite neu laden. |
| Umlaute in der Konsole kaputt | Windows-Codepage: `chcp 65001` vor dem Start des STT-Servers. |
| Oberfläche bleibt deutsch | In den Einstellungen unter **Oberfläche & Sprache** die Sprache wählen („Automatisch“ folgt der Browsersprache). Bei alten Installationen fehlt der Wert – einmal speichern. |
| `install-models.cmd` bricht mit „Kein Python 3 gefunden“ ab | Python 3.11/3.12 von python.org installieren und den Haken *Add python.exe to PATH* setzen; danach das Fenster neu öffnen. |
| `start.cmd` meldet „Installation unvollständig“ | Zuerst `install-models.cmd` ausführen (legt `server\.venv` und `server\.venv-qwen` an). |
| Ports 8765/8766 belegt | Alte Serverfenster schließen oder `start.cmd -Stop` ausführen; danach neu starten. |
| AMD-GPU wird trotzdem mit CPU genutzt | PyTorch erkennt ROCm nur mit ROCm-Build: `install-models.cmd -Rocm` (Linux/WSL2) bzw. `-AmdIndex …` (Windows). Prüfen mit `server\.venv\Scripts\python.exe -c "import torch; print(torch.cuda.is_available(), torch.version.hip)"`. |

---

## 8. Bekannte Grenzen

* **YouTube-DOM**: Die Erweiterung hängt an den Renderern des Live-Chats (`yt-live-chat-*`). Ändert YouTube die Struktur, kann ein Update nötig sein.
* **Sehr schnelle Chats**: Bei > ~10 Nachrichten/Sekunde begrenzt die Modell-Latenz die Anzeige; der LRU-Cache fängt Wiederholungen ab.
* **Musik/Stille**: Whisper-Halluzinationen („Untertitel der Amara.org-Community“) werden gefiltert, `[Musik]`-Marker bewusst unterdrückt. Qwen3-ASR erkennt Gesang zwar, übersetzt aber nur den erkannten Text.
* **Nemotron ist kein Streaming-Modell**: Es transkribiert komplette Aufnahmen, deshalb erscheinen Untertitel erst am Segmentende (oder mit `--nemotron-partials` teurer und früher).
* **Backend-Auswahl ist statisch**: Das Backend wird beim Start des STT-Servers festgelegt (`--backend`); ein Wechsel erfordert einen Neustart.
* **Nur Firefox**: Manifest V3 mit Event-Page (`background.scripts`). Chromium erfordert einen Service-Worker-Port.
* **Kein TTS**: Es wird nur Text eingeblendet, keine Sprachausgabe.

---

## KI-Hinweis

Diese Erweiterung wurde zu 100 % von DeepSeek AI geschrieben.
