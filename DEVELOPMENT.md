# Noodlefish – developer documentation

End-user guide: [README.md](README.md) · Deutsch: [README.de.md](README.de.md)

Everything below is for people who build, sign or modify Noodlefish: architecture, scripts, model
reference, protocols and tests.

---

## Architecture

```
┌─────────────── Firefox ───────────────┐        ┌─────────────── your PC ───────────────┐
│ content/youtube.js (all frames)       │  HTTP  │ llama.cpp / Ollama / LM Studio        │
│  · reads live-chat messages           │ ─────► │ (LLM translation)                     │
│  · catches Enter in the chat box      │        │ mt_server.py (NLLB-200)               │
│  · records stream audio               │        │ (dedicated text-to-text model)        │
│ background.js                         │  HTTP  │                                       │
│  · batch translation + cache + retry  │ ─────► │ stt_server.py (VAD + job queue)       │
│  · HTTP bridge to the STT server      │        │   ├─ faster-whisper                   │
│                                       │        │   ├─ Qwen3-ASR (transformers/vLLM)    │
│                                       │        │   └─ Nemotron 3.5 Transcribe (HTTP)   │
└───────────────────────────────────────┘        └───────────────────────────────────────┘
```

Technical properties of the extension:

* **Batching** – up to 8 chat messages per model call (numbered lines), falls back to single translation if the model breaks the numbering.
* **LRU cache** (4,000 entries) – keyed by translation style, from, to and text; recurring phrases cost no model call.
* **Response cleanup** – `…` blocks, code fences and prefixes are stripped; model output only ever reaches the DOM via `textContent` (no `innerHTML`, no XSS via model output).
* **Audio without extra permission** – audio is read via `createMediaElementSource()` directly from the `<video>` element (no `tabCapture`, no screen sharing). Playback stays untouched.
* **Data-centre friendly** – messages are only created when translation is needed; only the last 80 chat elements are inspected.
* **Translation style** – `natural` (default), `neutral`, `strict`, `cold`; `buildPrompt()` composes the numbered rules from the chosen style, unknown values fall back to `natural`, and the style is part of the cache key. The NMT server ignores the style (no instruction channel in seq2seq models).

---

## Scripts

### One-click installer (`install-models.cmd` / `install-models.ps1`)

Creates `server\.venv` and `server\.venv-qwen`, installs PyTorch (CUDA when available), the packages
and downloads the models to `%USERPROFILE%\models`. Repeatable (downloads only what is missing).

| Option | Effect |
| --- | --- |
| `-ModelsDir D:\models` | different target folder for the weights |
| `-Cpu` | PyTorch without CUDA (no NVIDIA driver needed) |
| `-Rocm` / `-RocmVersion rocm7.2` | AMD GPU under Linux/WSL2 (PyTorch ROCm wheels) |
| `-AmdIndex <URL>` | AMD's nightly index with Windows wheels (experimental) |
| `-TorchIndex <URL>` | any custom PyTorch index |
| `-SkipDeps` | download models only, leave packages alone |
| `-SkipNllb` / `-SkipQwen` / `-SkipWhisper` | skip individual models |
| `-WithWhisper` | additionally download faster-whisper |
| `-MtModel <repo>` | alternative text model (e.g. `facebook/nllb-200-distilled-600M`) |
| `-QwenModel <repo>` | alternative speech model (e.g. `Qwen/Qwen3-ASR-0.6B`) |
| `-NoMenu` | no interactive model menu (automation, used by `setup.cmd`) |
| `-DryRun` | only show which repo goes to which folder – no download, no packages |

Interactive menu (Enter = standard):

| Key | Preset |
| --- | --- |
| 1 | Standard: NLLB-200-3.3B + Qwen3-ASR-1.7B (~16 GB) |
| 2 | Lean: NLLB-200-distilled-600M + Qwen3-ASR-0.6B (~4 GB) |
| 3 | Text only: NLLB-200-3.3B (~13 GB) |
| 4 | Speech only: Qwen3-ASR-1.7B (~3.5 GB) |
| 5 | CPU set: NLLB-600M + faster-whisper large-v3-turbo (~4 GB) |
| 6 | Custom: text and speech model individually (or own HF repo/path) |
| 0 | Nothing (environments and packages only) |

### Analysis menu (`setup.cmd` / `setup.ps1`)

Prints hardware (CPU, RAM, GPUs with VRAM from `nvidia-smi`), ROCm driver, PyTorch per venv, local
models and ports; gives a recommendation and lets you change device (`auto`/`cuda`/`cpu`), STT
backend, spoken language, text model, translation mode (NMT server vs. Ollama/own server), install
models/PyTorch (index automatic/CPU/ROCm/AMD nightly), stop servers. Choices are stored in
`ytlt.config.json` (gitignored) and read by `start.cmd`; explicit CLI parameters win.

Translation mode: `[6]` sets `useNmt` in the config. `false` means "I use Ollama / llama.cpp /
LM Studio" – `start.cmd` and menu `[1]` then pass `-NoTranslate`, so the NMT server (and its VRAM
usage) is skipped entirely; only the STT server starts. `start.cmd -NoTranslate` still works as a
manual override, and `-NoTranslate:$false` forces the NMT server back on.

`setup.ps1 -Analyze` prints only the analysis, `-Quick` adopts the recommendation without asking.
Every submenu has a `[0] Back` entry that returns to the main menu without changing anything.

### Starter (`start.cmd` / `start.ps1` / `server\start-all.ps1`)

`start.cmd` checks the installation and starts translation + subtitles in separate windows;
`start.cmd -Stop` ends them (`Get-CimInstance Win32_Process` + `Stop-Process`).

```powershell
powershell -ExecutionPolicy Bypass -File server\start-all.ps1                     # NLLB + Qwen3-ASR (default)
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend whisper
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoTranslate -Language ja
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoSubs
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron -NemotronUrl http://127.0.0.1:8080
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron -NemotronSpeakers
```

Other switches: `-Device auto|cuda|cpu`, `-ModelsDir`, `-NllbPath`, `-ModelRepo`, `-Language`,
`-WhisperModel`, `-WhisperDevice`, `-WhisperComputeType`, `-QwenModel`, `-QwenDeviceMap`,
`-QwenDtype`, `-NemotronModel`, `-SilenceMs`, `-PartialMs`. `-Device auto` asks PyTorch in the
respective environment; ROCm reports as CUDA there, so the same call works for NVIDIA and AMD.

Model weights are resolved as local folder `%USERPROFILE%\models\<repo-name>` first, otherwise the
HF repo name is passed to the server (transformers then uses the HF cache or downloads).

---

## Building and testing

```powershell
powershell -ExecutionPolicy Bypass -File build-extension.ps1   # -> web-ext-artifacts/noodlefish-<version>.zip
powershell -ExecutionPolicy Bypass -File make-icons.ps1        # -> extension/icons/icon-*.png from logo.png
```

`build-extension.ps1` writes a ZIP with `/` as path separator (Firefox cannot resolve backslashes in
`jar:`), validates that all manifest references are present and skips dotfiles (so the
`.amo-upload-uuid` left by `web-ext sign` never ends up in a release archive).

`make-icons.ps1` cuts the mark above the wordmark out of `logo.png` (1254 px, white background),
turns the white background into alpha, puts the mark on a transparent square and renders
16/32/48/96/128 px.

Tests run without model weights:

```powershell
python -m unittest discover -s server/tests      # 49 tests: backends, transports, MT server, speaker tags
node --test tests\*.test.mjs                     # 38 tests: bridge, history, rendering, i18n, prompt styles
npx web-ext lint --source-dir extension          # 0 errors, 1 Android-only notice (desktop extension)
```

`tests/i18n.test.mjs` fails when translations are missing keys, empty values, differing placeholders
or unknown keys in HTML/JS.

---

## Loading and signing

### Temporary (any Firefox ≥ 140)

`about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `extension/manifest.json`.

### Unsigned ZIP in Firefox Developer Edition

`about:config` → `xpinstall.signatures.required` = `false` → `about:addons` → gear icon →
**Install Add-on From File…** → `web-ext-artifacts/noodlefish-<version>.zip`.

### Signing with AMO (`sign-extension.cmd` / `sign-extension.ps1`)

1. Create an AMO account and generate API credentials at
   <https://addons.mozilla.org/developers/addon/api/key/> (JWT issuer `user:<digits>:<digits>`,
   JWT secret: 64 hex characters, shown once).
2. Run `sign-extension.cmd` (builds the ZIP, calls `web-ext sign` and renames the result to
   `web-ext-artifacts/noodlefish-<version>.xpi`). The script asks for key and secret with a hidden
   prompt (paste via right-click – Ctrl+V does not work in PowerShell 5.1 secure prompts), trims
   quotes/whitespace, validates the formats and aborts on mismatches. Alternatively set
   `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET` beforehand.
3. Channels: `unlisted` (default) signs immediately and the XPI installs in every Firefox via
   `about:addons` → gear icon → **Install Add-on From File**; `-Channel listed` submits for the
   public AMO listing (review required).

Notes:

* `extension/manifest.json` carries `browser_specific_settings.gecko.id`
  (`yt-live-translate@local`), `strict_min_version: 140.0` (needed for `data_collection_permissions`)
  and `data_collection_permissions.required = ["none"]`.
* `web-ext` writes `extension/.amo-upload-uuid` (upload state) during signing; it is gitignored.
* Upload the unsigned ZIP to AMO for a new submission (a signed XPI triggers the "already signed"
  warning and gets re-signed).
* Release artifacts are attached to GitHub releases: `noodlefish-<version>.zip` (unsigned) and
  `noodlefish-<version>.xpi` (signed), with SHA-256 checksums in the release notes.

---

## Translation models

### LLM (chat + subtitles)

| Model | Size (Q4) | Strengths | Use |
| --- | --- | --- | --- |
| **`gemma3:12b`** | ≈ 8.1 GB | 140+ languages, very robust, no thinking tokens → minimal latency | GPU with ≥ 10 GB (fits a 3090 completely) |
| **`gemma3:4b`** *(default in the extension)* | ≈ 3.3 GB | same language coverage, very fast | CPU with 8+ cores, small GPU |
| **`qwen3:4b`** (`think:false`) | ≈ 2.5 GB | 100+ languages, extremely good at slang/context | GPU or strong CPU |
| **`translategemma:4b`** | ≈ 2.5 GB | Gemma 3 variant specialised on translation, 55 languages | when available in your Ollama version – usually best quality per GB |
| **`qwen3:8b`** / **`gemma3:12b`** | ≈ 5 / 8 GB | noticeably better for JP/KO/ZH/AR/HI and long sentences | GPU with 8–12 GB VRAM |
| **`hunyuan-mt:7b`** | ≈ 5 GB | specialised MT model (WMT top) | GPU, quality before latency |
| **`facebook/nllb-200-3.3B`** | 3.3 B (fp16 ≈ 6.6 GB) | 200 languages, deterministic, no prompt needed, real batch inference | NMT server, very many short chat lines |

For Ollama the extension automatically disables thinking mode (`think: false`) and sets
`keep_alive` (default `30m`) so the model stays in RAM.

The four translation styles (select in the settings, LLM providers only):

* **Natural** – keeps register, politeness, slang; laughter stays laughter (`w / 草 / 笑 / ㅋㅋ` → lol/haha/emoji).
* **Neutral** – matter-of-fact and fluent, no slang or emotion of the model's own.
* **Strict** – literal and complete, laughter words by their literal meaning.
* **Cold** – word by word, emotionless ("laugh" instead of "lol").

### NMT server (`mt_server.py`, NLLB-200)

NLLB is a classic encoder-decoder translator: no prompt formatting, no numbering errors, no
hallucination, batch inference. Interface: *NMT server (NLLB)*, base URL `http://127.0.0.1:8766`.

```powershell
cd server
.\.venv\Scripts\pip install -r requirements-mt.txt
.\.venv\Scripts\python mt_server.py `
    --model facebook/nllb-200-3.3B --device cuda --dtype float16 `
    --batch-size 16 --beams 4 --default-source eng_Latn
```

Flags: `--model` (HF repo or local path), `--device auto|cuda|cpu`, `--dtype float16|bfloat16|float32`,
`--batch-size`, `--max-length`, `--beams`, `--default-source`, `--language-scheme flores|iso`,
`--port` (8766), `--host`, `--log-level`.

* Language codes: the extension sends ISO codes (`ja`, `de`, `zh-TW`); the server maps them to
  FLORES-200 (`jpn_Jpan`, `deu_Latn`, `zho_Hant`) — see `server/nllb_languages.py`.
* Set the source language explicitly; with `auto` the server uses `langdetect` (if installed),
  which is unreliable on short lines.
* `--beams 1` halves the latency with slightly worse quality.
* Local weights: pass a folder (e.g. `--model C:\models\nllb-200-3.3B`); loaded as float16 (~6.6 GB
  VRAM), files stay fp32 on disk.
* Alternative text models: `facebook/nllb-200-distilled-600M`, `facebook/nllb-200-1.3B`, or
  `facebook/m2m100_418M` (MIT; needs `--language-scheme iso`).
* **License note:** `facebook/nllb-200-3.3B` is CC-BY-NC-4.0 – non-commercial only.
* The NMT server ignores the translation style setting (no instruction channel).

### Speech-to-text (subtitles)

| Model | Parameters | Strengths | Use |
| --- | --- | --- | --- |
| **`large-v3-turbo`** *(Whisper, default fallback)* | 809 M | best quality/latency ratio, ~8× faster than `large-v3`, 99 languages | GPU (≥ 4 GB VRAM) or strong CPU with `int8` |
| **`Qwen3-ASR-0.6B`** | 600 M | 30 languages + 22 Chinese dialects, language ID, music/singing, streaming with vLLM | live subtitles with little VRAM |
| **`Qwen3-ASR-1.7B`** *(default in the installer)* | 1.7 B | state of the art among open ASR models, robust with accents/noise | GPU with ≥ 6 GB |
| **`Nemotron-3.5-Transcribe-30B-A4B`** | 30 B MoE / ~4.3 B active | 4.71 % WER (EN) / 4.62 % (multilingual), 40 languages, speaker assignment, word timestamps, style by instruction | strong GPU/server |
| **`distil-large-v3`** | 756 M | ~6× faster than `large-v3`, very accurate – English only | English streams |
| **`parakeet-tdt-0.6b-v3`** | 600 M | top accuracy and speed for 25 European languages (NeMo) | maximum efficiency on GPU |
| **`small`** / **`medium`** | 244 M / 769 M | frugal, CPU capable | no GPU |
| **Streaming Zipformer (`sherpa-onnx`)** | ~70–200 M | true incremental recognition, < 300 ms latency | latency over accuracy |

STT backends (`stt_server.py --backend`):

| Backend | Source | Latency | Streaming | Extra effort |
| --- | --- | --- | --- | --- |
| `whisper` | faster-whisper (CTranslate2) | low | segment-wise (VAD) | one `pip install` |
| `qwen3-asr` | `qwen-asr` (transformers or vLLM) | very low | true streaming with `--qwen-stream` (vLLM) | `qwen-asr[vllm]`, GPU recommended |
| `nemotron` | HTTP: NeMo-Speech.cpp, vLLM or NIM | medium–high | no (speech LLM delivers complete recordings) | separate server process |

#### Qwen3-ASR

[Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR) (Apache-2.0) recognises language and content in one
pass. `qwen-asr` pins `transformers==4.57.x`, which conflicts with the NMT server (transformers 5.x) –
hence the separate environment `.venv-qwen`.

```powershell
python -m venv .venv-qwen
.\.venv-qwen\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu126
.\.venv-qwen\Scripts\pip install -U qwen-asr
.\.venv-qwen\Scripts\pip install webrtcvad-wheels websockets
.\.venv-qwen\Scripts\python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B
```

Important flags: `--qwen-model`, `--qwen-engine transformers|vllm`, `--qwen-device-map`,
`--qwen-dtype bfloat16|float16|float32`, `--qwen-attn`, `--qwen-max-new-tokens`, `--qwen-stream`
(vLLM only), `--qwen-stream-chunk-sec`, `--qwen-unfixed-chunks`, `--qwen-unfixed-tokens`.

Notes:

* True token streaming works only with `--qwen-engine vllm` (Linux/WSL2). On native Windows the
  `transformers` engine recomputes the growing segment every `--partial-ms` and sends `partial`
  events; the extension replaces the line so the subtitle grows along. `/health` reports
  `"streaming":false, "partials":true` in that case.
* Measured on an RTX 3090 (1.7B, transformers, 11 s sample): first partial ≈ 1.6 s after speech
  start, partial interval ≈ 1.1 s, final ≈ 1.0 s after the pause (`--silence-ms 500`). With
  `--silence-ms 350` and `--partial-ms 400`: ≈ 0.65 s interval, ≈ 0.7 s to final.
* Language codes are mapped to Qwen names (`de` → `German`); unknown codes fall back to auto-detect.
* Without GPU the transformers engine runs with `--qwen-device-map cpu --qwen-dtype float32`, but is
  too slow for live subtitles.
* If the first download hangs at 0 bytes, `set HF_HUB_DISABLE_XET=1` helps.

#### Nemotron 3.5 Transcribe

[Nemotron 3.5 Transcribe](https://research.nvidia.com/labs/nemotron/NVIDIA-Nemotron-3.5-Transcribe/)
(OpenMDW-1.1) is a speech LLM: transcribes complete recordings, assigns speakers, delivers word
timestamps, controls style by instruction. No streaming (`streaming_unsupported` for SALM models) –
the STT server keeps cutting segments by VAD and sends them individually.

```powershell
# Variant A: NeMo-Speech.cpp (GGUF, local, also CPU)
nemo-speech serve --asr-model models/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4.gguf --port 8080

# Variant B: vLLM / NIM with FP8 or BF16 checkpoint (endpoint /v1/chat/completions)

python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080 --nemotron-model salm
```

Style instruction examples:

```powershell
--nemotron-instruction "Transcribe with punctuation and capitalization. Context terms: CUDA, TensorRT, NVLink."
--nemotron-instruction "Audio transcription. Language: as spoken. Wording: verbatim, including fillers and repetitions. Formatting: punctuation and capitalization. Output: transcript only."
--nemotron-instruction "Transcribe this audio with punctuation and capitalization. Include all spoken words and verbal fillers. Put speaker tags <spk:0> <spk:1> <spk:2> <spk:3> on the transcription."
```

Further flags: `--nemotron-mode transcriptions` (multipart WAV to `/v1/audio/transcriptions` instead
of chat completions), `--nemotron-api-key`, `--nemotron-timeout`, `--nemotron-partials` (partial
results – expensive, each partial is a full call of the 30B model).

**Speaker recognition:** `--nemotron-speakers` appends the tag instruction automatically (if no
custom `--nemotron-instruction` is set), removes the tags from the text and delivers the number as
`speaker` (1-based, `<spk:0>` → speaker 1). `/health` and the `ready` event report
`"speakerTags": true`. The extension renders a coloured bar and label `1`…`6` per speaker; colours
are set in the settings.

Server-side parsing lives in `server/speaker_tags.py` (`<spk:N>`, `[Speaker N]`, `(speaker N)`,
`Speaker N:`; max 12 speakers).

### Hardware: NVIDIA (CUDA), AMD (ROCm), CPU

| Component | NVIDIA (CUDA) | AMD (ROCm) | CPU only |
| --- | --- | --- | --- |
| **NMT/NLLB** (`mt_server.py`, PyTorch) | ✅ | ✅ Linux/WSL2 with ROCm PyTorch; Windows only with AMD nightly wheels | ✅ (float32, ~5–15× slower) |
| **Qwen3-ASR** (`--qwen-engine transformers`) | ✅ bfloat16 | ✅ bfloat16 (gfx9/gfx10/gfx11) | ⚠️ float32 only, much slower |
| **faster-whisper** (CTranslate2) | ✅ CUDA | ❌ no ROCm (CTranslate2 is CUDA/CPU only) | ✅ `int8` is usable |
| **Nemotron** (external server) | ✅ vLLM/NIM | ✅ vLLM ROCm under Linux | ✅ NeMo-Speech.cpp |
| Chat translation via **llama.cpp** | ✅ CUDA | ✅ HIP/Vulkan builds (also Windows) | ✅ |

```powershell
# Linux / WSL2 with ROCm driver
install-models.cmd -Rocm                 # https://download.pytorch.org/whl/rocm7.0
install-models.cmd -Rocm -RocmVersion rocm7.2

# Windows: no official ROCm wheels; either CPU or AMD nightly (per GPU family)
install-models.cmd -AmdIndex https://rocm.nightlies.amd.com/v2/gfx110X-dgpu/
# families: https://rocm.nightlies.amd.com/v2/ (gfx110X-dgpu = RX 7000, gfx1151 = Strix Halo, ...)

# any custom index
install-models.cmd -TorchIndex https://download.pytorch.org/whl/rocm7.0
```

Without `-Rocm`/`-AmdIndex`: NVIDIA → CUDA 12.6, AMD on Windows → CPU, otherwise CPU. For subtitles on
an AMD card use Qwen3-ASR (PyTorch), not faster-whisper.

---

## Protocols

### STT server (HTTP, port 8765)

Firefox upgrades `ws://` connections opened by an extension to `wss://` (mixed-content upgrade), so
the extension talks to the STT server over HTTP; the WebSocket path `/stream` remains for test
clients.

| Direction | Endpoint / content |
| --- | --- |
| Client → Server | `POST /session` → `{"id":"…","type":"ready","backend":"qwen3-asr","model":"Qwen/Qwen3-ASR-1.7B","streaming":false,"sampleRate":16000}` |
| Client → Server | `POST /session/{id}/audio` – body: raw PCM bytes (s16le, mono, 16 kHz), about 240 ms per call |
| Client → Server | `POST /session/{id}/config` – `{"language":"ja"}` |
| Client → Server | `POST /session/{id}/flush` – finish the current segment |
| Client → Server | `GET /session/{id}/events?since=N&wait=10` – long poll → `{"events":[…],"next":M}` |
| Client → Server | `DELETE /session/{id}` – ends the session (expires after 90 s without audio) |
| Server → Client | `{"type":"partial","text":"…","lang":"ja"}`, `{"type":"final","text":"…","lang":"ja","duration":2.4}`, `{"type":"error","message":"…"}`; with speaker recognition additionally `"speaker": 2` (1-based) |
| Health | `GET /health` → backend, model, streaming, partials, speakerTags |

Manual client for WAV files: `server/tests/stt_client.py` (needs only numpy).

### NMT server (HTTP, port 8766)

| Direction | Message |
| --- | --- |
| Client → Server | `{"texts":["…"],"source":"ja","target":"de"}` (ISO-639-1 or FLORES-200 codes) |
| Server → Client | `{"translations":["…"],"source":"jpn_Jpan","target":"deu_Latn","ms":42}` |
| Health | `{"ok":true,"model":"facebook/nllb-200-3.3B","device":"cuda","languages":202}` (`GET /health`) |

Empty lines are passed through in place, not sent to the model and not counted as errors.

---

## Project structure

```
extension/
  manifest.json          Manifest V3 (Firefox, event page)
  background.js          provider connection, batch translation, cache, STT HTTP bridge
  shared/i18n.js         interface translation catalogue (9 languages) + text helpers
  shared/languages.js    language catalogue (display names + prompt names)
  shared/subtitle-history.js  subtitle history (pure data structure)
  shared/subtitle-view.js     renders the history lines
  shared/floating-window.js   floating window geometry (move/resize)
  content/youtube.js     chat translation, send interception, audio capture, subtitles
  styles/chat.css        styles for translations, pill, badge, subtitles
  ui/options.html|js     settings incl. connection test, model list, interface language
  ui/popup.html|js       quick access
  icons/icon-*.png       generated from logo.png by make-icons.ps1
server/
  stt_server.py          STT hub: VAD, segmentation, job queue, HTTP and WS transport
  mt_server.py           NMT server (NLLB-200) with /translate and /health
  download_models.py     downloads NLLB / Qwen3-ASR / faster-whisper into a target folder
  nllb_languages.py      ISO-639-1 -> FLORES-200
  speaker_tags.py        speaker tag parser (<spk:N>, [Speaker N], ...)
  backends/base.py       backend interface (segment and streaming path)
  backends/whisper_backend.py     faster-whisper
  backends/qwen3_asr_backend.py   Qwen3-ASR (transformers/vLLM, native streaming)
  backends/nemotron_backend.py    Nemotron 3.5 Transcribe (HTTP: NeMo-Speech.cpp/vLLM/NIM)
  tests/                 unittest suite (backends, MT server, both pipeline paths, speaker tags)
  tests/stt_client.py    manual HTTP client for WAV files
  requirements.txt
  requirements-qwen3-asr.txt
  requirements-mt.txt
tests/                    Node tests of the extension (STT bridge, history, rendering, i18n, prompts, window)
logo.png                  source logo (icon generation)
make-icons.ps1            generates extension/icons/icon-*.png from logo.png
install-models.ps1/.cmd   one-click installer (environments, packages, models)
setup.ps1/.cmd            analysis + selection menu, writes ytlt.config.json
start.ps1/.cmd            quick start (checks installation, starts servers, -Stop stops them)
build-extension.ps1       builds the installable ZIP into web-ext-artifacts/
sign-extension.ps1/.cmd   signs the extension at addons.mozilla.org (web-ext sign)
```

### Extending interface languages

All visible texts live in `extension/shared/i18n.js` under one key per language. To add a language:

1. Add a block to `MESSAGES` (all keys of the `de` block) and add the code to `LOCALES`.
2. Add the display name to `NATIVE` (appears in the dropdown).
3. Check with `node --test tests\i18n.test.mjs` – the test reports missing or extra keys, empty texts
   and differing placeholders.

Language names in dropdowns come from `Intl.DisplayNames`, so they do not need to be translated.
The `EXTRA` block at the end of `i18n.js` holds keys added after the main translation blocks.
