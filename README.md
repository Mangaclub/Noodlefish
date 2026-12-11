<div align="center">

# 🐟 Noodlefish

**Watch and talk in YouTube live streams — in any language, entirely on your own machine.**

Live chat translation · write in your language, send in theirs · real-time subtitles from the stream audio · 9 interface languages

**No cloud. No accounts. No API keys. No telemetry.**

`Firefox 128+` · `Windows / Linux` · `NVIDIA · AMD · CPU` · `Apache-2.0`

🇩🇪 [Deutsche Dokumentation (ausführlich)](README.de.md)

</div>

---

## Why this exists

Live streams are where people actually talk to each other — but the chat of a Japanese stream is noise
if you read German, and typing German into it means nobody answers you. Every existing "translate" add-on
sends your chat text, your subtitles and your viewing habits to someone else's server.

Noodlefish does the whole job on hardware you already own:

* **Chat in, your language out** — every incoming message is translated locally and shown beneath the original.
* **Your language in, their language out** — what you type is translated into the stream's language before it is sent.
* **Speech in, readable subtitles out** — the stream audio is transcribed and translated while you watch, in a window you can drag anywhere.

Nothing leaves your machine. The only network traffic is between Firefox and `127.0.0.1`.

---

## Features

### 1. Live chat, translated in place

* Translates new messages of the YouTube live chat and renders the result **below the original** (or replaces it).
* **Batching**: up to 8 messages per model call, so a busy chat does not spawn hundreds of requests.
* **LRU cache** with 4 000 entries — repeated phrases and emotes cost nothing.
* Numbered request format with automatic fallback to single requests if the model breaks the numbering.
* Only the visible tail of the chat (~80 elements) is processed, so long sessions stay cheap.
* Toggle on/off in one click from the **pill in the chat header** (`🌐 ON/OFF`).

### 2. Write in your language, send in theirs

Type German, press Enter, and the stream sees Japanese:

1. Enter is intercepted in the chat box, the text is translated into the configured chat language.
2. The translation is written into YouTube's input field through a **synthetic `paste` event** — this is what
   updates YouTube's internal Polymer model, so the send button becomes active with the *translated* text.
3. With *"send right after translating"* enabled it is submitted automatically; otherwise it stays in the box
   for a second look, so a second Enter sends it unchanged.
4. If anything fails, the badge tells you which step failed and **your original text is restored** — no lost messages.

### 3. Live subtitles: speech → text → translation

* Audio is taken straight from the `<video>` element (`createMediaElementSource`) — no tab capture, no permission prompt, playback stays untouched.
* A local STT server segments the audio (VAD + silence detection) and streams partial results back.
* The transcript is translated by the same local NMT model, so subtitles follow the speaker within about a second.
* Measured on an RTX 3090 with Qwen3-ASR: **first partial ≈ 1.5 s**, then a new result roughly every **1.1 s**
  (≈ 0.65 s with `--partial-ms 400`), final result 0.7–1.0 s after the segment ends.
* Three interchangeable backends: **Qwen3-ASR** (default), **faster-whisper**, **Nemotron 3.5 Transcribe**.

### 4. A subtitle window you can put wherever you want

* Floating window: drag the header to move, resize from the bottom-right corner, double-click to reset.
  Geometry is validated and saved (`settings.sttWindow`), so it survives reloads and applies to every stream.
* Or a banner over the player, top or bottom — both follow the video into fullscreen.
* **Subtitle history** (1–9 lines): older lines stay visible and fade out, so you can read along instead of
  chasing the disappearing line. Auto-hide is configurable (0 = never).
* Font size 12–48 px, optional second line with the original transcript.

### 5. Nine interface languages

The popup, the settings page and every in-chat hint exist in **German, English, Spanish, French,
Portuguese (BR), Russian, Japanese, Korean and Chinese (Simplified)** — selectable, or automatic from the
browser language. Language names in every picker come from `Intl.DisplayNames`, so all 50 supported
translation languages are displayed in *your* language.

### 6. Bring your own model

| Provider | What it is | Use it for |
| --- | --- | --- |
| **NMT server** (`server/mt_server.py`) | dedicated NLLB-200-3.3B text-to-text server | best quality/latency for short chat lines and subtitles |
| **llama.cpp / LM Studio / vLLM** | any OpenAI-compatible endpoint | one model for everything, fully portable |
| **Ollama** | native Ollama API | easiest setup if you already run Ollama |

The extension only ever talks to the URL you configure — loopback by default, and any non-local host needs
an explicit permission click.

---

## Quick start

**Prerequisites:** Firefox 128+, Python 3.11/3.12 (Haken bei *Add python.exe to PATH*), ~20 GB disk,
and optionally an NVIDIA/AMD GPU.

```powershell
# 1) environments + models (~17 GB: NLLB-200-3.3B + Qwen3-ASR-1.7B)
install-models.cmd

# 2) hardware analysis + menu (device, backend, language) – saves ytlt.config.json
setup.cmd

# 3) later: start servers without the menu
start.cmd          # …and `start.cmd -Stop` shuts them down again
```

Then in Firefox: `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** →
`extension/manifest.json`. Open a live stream, reload the tab, done.

A permanent (unsigned) install is possible in Firefox Developer Edition with
`xpinstall.signatures.required=false` + `about:addons` → gear → **Install Add-on From File**.
Build the XPI with `build-extension.ps1`.

### `setup.cmd` — analysis and menu

It inspects your machine and tells you what will actually work:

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

Detected: OS, PowerShell, Python, CPU, RAM, all GPUs (VRAM via `nvidia-smi`), ROCm runtime, PyTorch state
per environment (`version`, `CUDA`, `HIP`, GPU availability, device name), model presence (models folder or
Hugging Face cache), free disk, occupied ports. Menu: start · device (`auto`/`cuda`/`cpu`) · STT backend ·
spoken language · install/repair models incl. **PyTorch index choice** (automatic / CPU / ROCm / AMD nightly) ·
stop servers · refresh analysis.

Non-interactive: `setup.ps1 -Analyze` (report only) and `setup.ps1 -Quick -NoStart` (accept the recommendation).

---

## Requirements

| | Minimum | Comfortable |
| --- | --- | --- |
| OS | Windows 10, Ubuntu 22.04+ | Windows 11, Ubuntu 24.04, WSL2 |
| RAM | 16 GB | 32 GB |
| GPU | CPU only (slow subtitles) | NVIDIA 8 GB+ (RTX 3060) or AMD with ROCm |
| Disk | ~18 GB (NLLB 3.3B + Qwen3-ASR) | +4 GB for faster-whisper |

Smaller footprint: `install-models.cmd -QwenModel Qwen/Qwen3-ASR-0.6B` and
`mt_server.py --model facebook/nllb-200-distilled-600M`.

### GPU support

`start-all.ps1 -Device auto` asks PyTorch directly, so **CUDA and ROCm use the same path** — ROCm reports
itself as `cuda` inside PyTorch. `-Device cpu` forces CPU.

| Component | NVIDIA | AMD (ROCm) | CPU |
| --- | --- | --- | --- |
| NLLB (`mt_server.py`) | ✅ | ✅ Linux/WSL2 (`install-models.cmd -Rocm`) | ✅ |
| Qwen3-ASR (transformers) | ✅ bfloat16 | ✅ bfloat16 | ⚠️ slower |
| faster-whisper (CTranslate2) | ✅ | ❌ **no ROCm** | ✅ int8 |
| Nemotron | ✅ external server | ✅ vLLM-ROCm (Linux) | ✅ NeMo-Speech.cpp |

PyTorch ships ROCm wheels for **Linux only**; on Windows, AMD's own nightly index
(`https://rocm.nightlies.amd.com/v2/<gfx-family>/`) provides experimental wheels —
`install-models.cmd -AmdIndex …`. Without it the installer stays on CPU and says so.

---

## Architecture

```
┌──────────────── Firefox ────────────────┐        ┌───────────── your machine ──────────────┐
│ content/youtube.js (all frames)         │        │                                          │
│  · reads live chat messages             │  HTTP  │  llama.cpp / Ollama / LM Studio          │
│  · intercepts Enter in the chat box     │ ─────► │  (LLM translation)                       │
│  · captures stream audio                │        │  mt_server.py (NLLB-200)                 │
│ background.js                           │        │  (dedicated text-to-text model)          │
│  · batch translation + cache + retry    │        │                                          │
│  · HTTP bridge to the STT server        │  HTTP  │  stt_server.py (VAD + job queue)         │
│                                         │ ─────► │   ├─ faster-whisper                      │
│                                         │        │   ├─ Qwen3-ASR (transformers/vLLM)       │
│                                         │        │   └─ Nemotron 3.5 Transcribe (HTTP)      │
└─────────────────────────────────────────┘        └──────────────────────────────────────────┘
```

**Why HTTP and not WebSocket?** Firefox upgrades every `ws://` connection opened from an extension context
to TLS — the server receives a ClientHello (`16 03 01 …`) and answers `403`, the socket closes with `1006`.
No preference fixes that; plain `fetch` to `http://127.0.0.1` works. Audio therefore goes
`POST /session` → `POST /session/{id}/audio` → long-poll `GET /session/{id}/events`. The WebSocket route
(`/stream`) still exists for the test client.

| Model | Role | Why |
| --- | --- | --- |
| **facebook/nllb-200-3.3B** | text → text | 200 languages, no prompt needed, deterministic, ideal for many short lines |
| **Qwen/Qwen3-ASR-1.7B** | speech → text | strong on Japanese/Korean/Chinese, 52 languages, decent on consumer GPUs |
| **faster-whisper large-v3-turbo** | speech → text | fastest CPU path, CTranslate2 + int8 |
| **NVIDIA Nemotron 3.5 Transcribe** | speech → text | speech-LLM, speaker tags and instruction control via an external HTTP server |

---

## Configuration

Everything lives in the extension's settings page: provider + URL + model, chat languages, display mode,
subtitle layout/window, font size, history length, auto-hide, UI language. Server-side switches live in the
starter scripts (`start-all.ps1 -Device`, `-SttBackend`, `-Language`, `-PartialMs`, `-SilenceMs`, `-ModelsDir`).

`ytlt.config.json` (written by `setup.cmd`) keeps the chosen device/backend/language for `start.cmd`.

---

## Troubleshooting (first aid)

| Symptom | Fix |
| --- | --- |
| “Translation failed” on every message | Settings → **Test connection**; check the URL/provider, `http://127.0.0.1:8766/health` |
| Server log full of `Invalid HTTP request received` | Something still speaks `ws://` — use the HTTP transport (≥ 1.3.0) |
| “STT unavailable” | `http://127.0.0.1:8765/health`, check `sttUrl` in the settings |
| Sent message arrives as the original | Second Enter sends the already-translated text (it is not re-translated) |
| AMD GPU still runs on CPU | `install-models.cmd -Rocm` (Linux/WSL2) or `-AmdIndex …` (Windows) |
| Ports 8765/8766 busy | `start.cmd -Stop`, then start again |
| Everything still in German | Settings → **Interface & language** |

The full German reference — protocol tables, every flag, all measured latencies, ROCm/CUDA details —
is in **[README.de.md](README.de.md)**.

---

## Development

```powershell
# extension (no models needed): bridge, subtitle history, rendering, window geometry, i18n
node --test tests\*.test.mjs

# server: backends, transports, both pipeline paths
server\.venv\Scripts\python.exe -m unittest discover -s server/tests

# build the installable ZIP (correct '/' separators, self-checked)
build-extension.ps1
```

```
extension/
  manifest.json          Manifest V3 (Firefox, event page)
  background.js          providers, batch translation, cache, STT HTTP bridge
  shared/i18n.js         UI catalogue (9 languages) + text helpers
  shared/languages.js    language catalogue (display + prompt names)
  shared/subtitle-history.js   subtitle history (pure data structure)
  shared/subtitle-view.js      renders history rows
  shared/floating-window.js    floating-window geometry (drag/resize)
  content/youtube.js     chat translation, send interception, audio capture, subtitles
  styles/chat.css        translations, pill, badge, subtitles
  ui/options.html|js     settings incl. connection test, model list, UI language
  ui/popup.html|js       quick access
server/
  stt_server.py          STT hub: VAD, segmentation, job queue, HTTP + WS transport
  mt_server.py           NMT server (NLLB-200) with /translate and /health
  download_models.py     fetches NLLB / Qwen3-ASR / faster-whisper
  backends/              whisper · qwen3-asr · nemotron
  tests/                 unittest suite
* .ps1 / *.cmd            installer, analysis+menu, starter, XPI build
```

Contributions welcome — especially new UI languages (`shared/i18n.js`, guarded by `tests/i18n.test.mjs`)
and additional STT backends (`server/backends/`).

---

## Known limits

* **YouTube DOM**: the extension hooks into `yt-live-chat-*` renderers; a YouTube structure change may need an update.
* **Very busy chats** (> ~10 messages/s): model latency caps how fast translations appear; the LRU cache absorbs repeats.
* **Music/silence**: Whisper hallucinations (“subtitles by the Amara.org community”) are filtered; Qwen3-ASR recognizes singing but translates only what it hears.
* **Nemotron is not a streaming model**: it transcribes complete recordings, so subtitles arrive at segment end (or earlier with `--nemotron-partials`, at extra cost).
* **No cloud quality ceiling**: local models are good, but a 3.3B NMT model is not a frontier chat model — that is the price of privacy.

---

## Privacy

All requests go to `127.0.0.1` or a host you configure yourself. No analytics, no remote config, no accounts.
Chat text and audio never leave your machine. The extension declares
`data_collection_permissions.required = ["none"]`.

## License

[Apache License 2.0](LICENSE). Model weights keep their own licenses and are downloaded separately.
