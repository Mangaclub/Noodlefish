<p align="center">
  <img src="logo.png" width="200" alt="Noodlefish">
</p>

# 🐟 Noodlefish – YouTube Live-Chat Translator (local)

> 🇩🇪 Deutsch: [README.de.md](README.de.md)

**Noodlefish** is a Firefox extension that translates YouTube live chats **fully locally** – no cloud, no
API keys, no telemetry. Your own messages are also translated back into the stream's language before
sending, and optionally **real-time subtitles** of the stream audio run through a local
speech-to-text server.

---

## Quick start for absolute beginners (Windows)

No programming knowledge needed – seven small steps, a few minutes plus the download.

1. Install **Python 3.11 or 3.12** from [python.org](https://www.python.org/downloads/) – tick
   *Add python.exe to PATH* during setup.
2. On this page click the green **Code** button → **Download ZIP**, and unzip the folder somewhere you
   can find again – for example in your Documents (`Dokumente\Noodlefish`).
3. In that folder double-click **`install-models.cmd`**, type **1**, press Enter. The models are downloaded
   now (about 16 GB) – grab a coffee ☕, this only has to run once.
4. Double-click **`setup.cmd`**, type **1**, press Enter. Two small server windows open – just leave them
   running while you watch.
5. Install the extension: on the [latest release](../../releases/latest) page download
   `noodlefish-<version>.xpi` from the *Assets* section. In Firefox open `about:addons`, click the gear
   icon ⚙ → **Install Add-on From File…**, pick that `.xpi`. (Firefox Developer Edition can also install
   the unsigned ZIP – see 2.1.)
6. Open any YouTube live stream, press **F5**, and click the Noodlefish icon in the toolbar → **Settings**:
   - **Interface**: `NMT server (NLLB)` – the base URL fills itself in → **Test connection** (should
     report a green OK).
   - **Language in the stream**: e.g. Japanese · **Target language for me**: German.
   - **Live subtitles**: tick **Enable subtitles**.
   - Click **Save**.
7. That's it! From now on just double-click **`start.cmd`** and reload your stream.

Want nicer chat translations (slang, laughter)? Install [Ollama](https://ollama.com), run
`ollama pull gemma3:4b`, then in Settings choose **Interface: Ollama** and model `gemma3:4b` – there you
also find the translation style (natural / neutral / strict / cold).

The double-click files are for Windows. On Linux/macOS the Python servers run as described in 2.2/2.3.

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

---

## 1. Features

| Feature | Description |
| --- | --- |
| **Translate chat** | Every new live-chat message is translated into your target language and shown under the original (or replaces it). |
| **Translate input** | You type in your language, press Enter – the message is translated into the stream language and sent. |
| **Live subtitles** | Stream audio is transcribed and translated locally – as a **floating window** (freely movable and resizable) or as a banner over the player, also in fullscreen. Three STT engines to choose from: faster-whisper, Qwen3-ASR (with true streaming) and Nemotron 3.5 Transcribe. |
| **Subtitle history** | The last sentences stay on screen and fade towards the top – read along instead of chasing after them. |
| **Speaker colours** | If the speech model emits speaker tags (e.g. Nemotron 3.5 Transcribe), every speaker gets a coloured bar, a short label (1–6) and their own colour – configurable in the settings. |
| **Quick access** | Two small pill toggles in the chat header (fallback: directly above the input box): chat and send translation on/off with one click – they do not cover the input box. |
| **Local by design** | No cloud service, no telemetry, no data sharing. All requests go to `127.0.0.1` or your own server. |
| **Multilingual interface** | Popup, settings and chat hints are available in German, English, Spanish, French, Portuguese (BR), Russian, Japanese, Korean and Chinese – switchable in the settings, default is the browser language. |

Technical properties:

* **Batching** – up to 8 chat messages per model call (numbered lines), falls back to single translation if the model breaks the numbering.
* **LRU cache** (4,000 entries) – recurring phrases cost no model call.
* **Response cleanup** – `…` blocks, code fences and prefixes are stripped; model output only ever reaches the DOM via `textContent` (no `innerHTML`, no XSS via model output).
* **Audio without extra permission** – audio is read via `createMediaElementSource()` directly from the `<video>` element (no `tabCapture`, no screen sharing). Playback stays untouched.
* **Data-centre friendly** – messages are only created when translation is needed; only the last 80 chat elements are inspected.

---

## 2. Installation

Ready-made builds are on the [Releases](../../releases) page: `noodlefish-<version>.xpi` (signed by
Mozilla, installs in any Firefox 140+) and `noodlefish-<version>.zip` (unsigned, for Firefox Developer
Edition).

### 2.0 Quick start (one-click installer + starter)

Two double-clicks are enough for normal operation – Python 3.11/3.12 must be installed
(tick *Add python.exe to PATH*):

```powershell
install-models.cmd      # creates server\.venv and server\.venv-qwen, installs PyTorch (CUDA when available),
                        # packages and downloads the models to %USERPROFILE%\models
setup.cmd               # analysis + selection menu: checks hardware, PyTorch, models, ports and starts
start.cmd               # starts straight away with the saved selection (no menu)
start.cmd -Stop         # stops both servers again
```

**Model selection in the installer** – `install-models.cmd` asks at start what should be loaded
(Enter = standard; the scripts print their console in German):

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

In short: **1** = standard, **2** = lean, **3** = text only, **4** = speech only, **5** = CPU set,
**6** = custom (text and speech model individually), **0** = nothing (environments and packages only).

For automation/scripts: `-NoMenu` skips the prompt, `-DryRun` only shows which repo would go to which
folder (no download, no packages). Individual models still work directly:
`install-models.cmd -MtModel facebook/nllb-200-1.3B -SkipQwen`.

**Analysis & selection menu (`setup.cmd`)** – made for exactly the cases where the hardware is not
unambiguous (AMD without ROCm PyTorch, CPU-only, ports in use):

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

Menu items: **start**, device (`auto`/`cuda`/`cpu`), STT backend, spoken language,
**install models/PyTorch** (including the choice of PyTorch index: automatic, CPU, ROCm, AMD nightly),
stop servers, reload analysis. The selection is stored in `ytlt.config.json` (not in the repo) and
used by `start.cmd` without arguments; explicit parameters take precedence.
`setup.ps1 -Analyze` only prints the analysis, `-Quick` adopts the recommendation without asking.

The installer is repeatable (it only downloads what is missing) and understands these options:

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
| `-QwenModel Qwen/Qwen3-ASR-0.6B` | smaller speech recognition model |

`start.cmd` additionally knows `-Device auto|cuda|cpu` (default `auto`: CUDA **or** ROCm, otherwise CPU).

Both scripts are pure PowerShell files (ASCII, PS 5.1 compatible) and only call existing standard
tools. `start.ps1` first checks whether environments and models are present, and otherwise points to
the installer. Models in `%USERPROFILE%\models` are preferred; if they are missing there, the
Hugging Face cache or the repo is used.

### 2.1 Loading the extension

**Developer mode (temporary, any Firefox ≥ 140):**

1. Open `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…** → select `extension/manifest.json`.

**Release ZIP in Firefox Developer Edition (permanent, unsigned):**

1. `about:config` → set `xpinstall.signatures.required` to `false`.
2. `about:addons` → gear icon → **Install Add-on From File…** → pick `web-ext-artifacts/noodlefish-<version>.zip`
   (or the `noodlefish-<version>.zip` attached to the GitHub release).
3. Confirm the dialog – Developer Edition keeps the extension across restarts.

Note when building the ZIP: entries need `/` as path separator (`ui/popup.html`). `Compress-Archive`
writes backslashes – Firefox then cannot find its own files ("could not find file …").
`build-extension.ps1` handles this.

**Signing for regular Firefox (AMO):**

1. Create an account on addons.mozilla.org and get API credentials at
   <https://addons.mozilla.org/developers/addon/api/key/>.
2. Run `sign-extension.cmd` (or set `WEB_EXT_API_KEY` / `WEB_EXT_API_SECRET` beforehand).
   Default channel is `unlisted`: Mozilla signs right away and the XPI installs in every Firefox via
   `about:addons` → gear icon → **Install Add-on From File**. `-Channel listed` submits to the public
   AMO listing instead (review required).
3. Result: `web-ext-artifacts/noodlefish-<version>.xpi` – can be attached to a release like the ZIP.

Icons: `extension/icons/icon-*.png` are generated from `logo.png` –
```powershell
powershell -ExecutionPolicy Bypass -File make-icons.ps1   # 16, 32, 48, 96, 128 px, transparent background
```
The script cuts out the mark without the wordmark, turns the white background transparent
(otherwise the logo appears as a white box in dark themes) and scales it to the icon sizes.

After loading: toolbar icon → **Settings**.

### 2.2 Providing a local translation model

The extension knows three interfaces. Which one you use only decides how quality and latency are
distributed – all of them run locally.

**A) llama.cpp (portable, no installation, recommended for GPU)**

```powershell
# Unpack the release ZIP (e.g. llama-bXXXXX-bin-win-cuda-13.5-x64.zip + cudart-…-x64.zip)
llama-server -hf ggml-org/gemma-3-12b-it-GGUF:Q4_K_M --jinja -ngl 99 -c 8192 --port 8080
```

In the extension: *Interface → OpenAI-compatible*, base URL `http://127.0.0.1:8080`, model via
**Load models**. `-ngl 99` pushes all layers onto the GPU; `--jinja` enables the full chat template.

**B) Ollama (includes model management)**

```powershell
ollama pull gemma3:12b
ollama serve                   # listens on http://127.0.0.1:11434
```

**C) NMT server with NLLB-200 (dedicated text-to-text model, see 3.1)**

```powershell
cd server
.\.venv\Scripts\pip install -r requirements-mt.txt
.\.venv\Scripts\python mt_server.py --model facebook/nllb-200-3.3B --device cuda --dtype float16
```

In the extension: *Interface → NMT server (NLLB)*, base URL `http://127.0.0.1:8766`.

Then in each case **Load models** → pick the model → **Test connection**. The test translates
"Hallo! Wie geht es dir?" and shows the latency.

### 2.3 Optional: STT server for subtitles

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt          # faster-whisper (default)
.\.venv\Scripts\python stt_server.py --backend whisper --model large-v3-turbo --device auto
```

The convenience starter `server\start-all.ps1` starts translation and subtitles together and by
default uses **Qwen3-ASR** from its own environment `.venv-qwen`; `-SttBackend whisper` switches to
faster-whisper from `.venv`.

Other engines (details in [section 3.3](#33-stt-backends-compared)):

```powershell
# Qwen3-ASR (Alibaba, 52 languages, native streaming with vLLM)
.\.venv\Scripts\pip install -U "qwen-asr[vllm]"
.\.venv\Scripts\python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B `
    --qwen-engine vllm --qwen-stream

# Nemotron 3.5 Transcribe (NVIDIA, speech LLM; separate HTTP server required)
nemo-speech serve --asr-model models/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4.gguf --port 8080
.\.venv\Scripts\python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080
```

Then enable **Live subtitles** in the settings. The server announces itself at `http://127.0.0.1:8765`;
`http://127.0.0.1:8765/health` shows backend, model and whether true streaming is active. On connect
the extension briefly shows exactly this information.

> **Why HTTP and not WebSocket?** Firefox always upgrades `ws://` connections opened by an extension
> to `wss://` (mixed-content upgrade) – the local server would then receive a TLS ClientHello instead
> of a handshake and answer with "Invalid HTTP request". Plain `fetch` to `http://127.0.0.1` is not
> affected, which is why the audio channel runs over HTTP.

Test without YouTube (sends a WAV file through the whole chain, only `numpy` required):

```powershell
.\.venv-qwen\Scripts\python tests\stt_client.py sample.wav                  # Qwen3-ASR
.\.venv\Scripts\python tests\stt_client.py sample.wav http://127.0.0.1:8765 ja
```

---

## 3. Model recommendations (open source, local)

### 3.1 Translation (chat + subtitles)

What matters is **latency per short message** and **language coverage**. For chat text, modern
instruct LLMs beat classic NMT models (NLLB-200, M2M-100), because they hit slang, irony and context
better.

| Model | Size (Q4) | Strengths | Use |
| --- | --- | --- | --- |
| **`gemma3:12b`** | ≈ 8.1 GB | 140+ languages, very robust, no thinking tokens → minimal latency | GPU with ≥ 10 GB (fits a 3090 completely) |
| **`gemma3:4b`** *(default in the extension)* | ≈ 3.3 GB | same language coverage, very fast | CPU with 8+ cores, small GPU |
| **`qwen3:4b`** (`think:false`) | ≈ 2.5 GB | 100+ languages, extremely good at slang/context | GPU or strong CPU |
| **`translategemma:4b`** | ≈ 2.5 GB | Gemma 3 variant specialised on translation, 55 languages | when available in your Ollama version – usually best quality per GB |
| **`qwen3:8b`** / **`gemma3:12b`** | ≈ 5 / 8 GB | noticeably better for JP/KO/ZH/AR/HI and long sentences | GPU with 8–12 GB VRAM |
| **`hunyuan-mt:7b`** | ≈ 5 GB | specialised MT model (WMT top) | GPU, quality before latency |
| **`facebook/nllb-200-3.3B`** | 3.3 B (fp16 ≈ 6.6 GB) | 200 languages, deterministic, no prompt needed, real batch inference | NMT server, very many short chat lines |

> For Ollama the extension automatically disables thinking mode (`think: false`) and sets
> `keep_alive` (default `30m`) so the model stays in RAM – that is the biggest latency lever for
> live chat.

#### NLLB-200-3.3B in detail

NLLB is not a chat model, but a classic encoder-decoder translator. For live chat that is an
advantage: no prompt formatting, no numbering errors, no hallucination, and a batch can translate
dozens of lines at once.

```powershell
cd server
.\.venv\Scripts\pip install -r requirements-mt.txt
.\.venv\Scripts\python mt_server.py `
    --model facebook/nllb-200-3.3B --device cuda --dtype float16 `
    --batch-size 16 --beams 4 --default-source eng_Latn
```

* Language codes: the extension sends ISO codes (`ja`, `de`, `zh-TW`); the server maps them to
  FLORES-200 (`jpn_Jpan`, `deu_Latn`, `zho_Hant`) — see `server/nllb_languages.py`.
* **Set the source language explicitly.** With `auto` the server uses `langdetect` (if installed);
  for Japanese, `ja` as *stream language* is clearly more reliable than any detection on short lines.
* `--beams 1` halves the latency with slightly worse quality; `--batch-size` determines how many
  chat lines are translated per model call.
* The interplay with the target language stays as before: incoming `stream language → target
  language for me`, outgoing `target language in chat`.
* NLLB produces no speech output and no timestamps; the STT server remains responsible for subtitles.

**Local weights instead of Hugging Face cache.** The fp32 checkpoint is ~16.7 GB; if you don't want
it in the cache (`%USERPROFILE%\.cache\huggingface`), download the files once into your own folder
and pass the path:

```powershell
.\.venv\Scripts\python mt_server.py --model C:\models\nllb-200-3.3B --device cuda --dtype float16
```

On load they are converted to float16 (~6.6 GB VRAM); the files on disk stay fp32.

**Start everything at once** (NMT + subtitles in separate windows, including readiness check):

```powershell
# Default: NLLB translation + Qwen3-ASR subtitles (from .venv-qwen)
powershell -ExecutionPolicy Bypass -File server\start-all.ps1

# Subtitles with faster-whisper instead of Qwen3-ASR
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend whisper

# Subtitles only (no NMT server), language fixed to Japanese
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoTranslate -Language ja

# Translation only
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -NoSubs

# Nemotron 3.5 Transcribe via an already running server
powershell -ExecutionPolicy Bypass -File server\start-all.ps1 -SttBackend nemotron `
    -NemotronUrl http://127.0.0.1:8080
```

The path to the NLLB weights is looked up automatically as `%USERPROFILE%\models\<repo-name>` and
otherwise set via `-NllbPath`. Different text model at start:

```powershell
start.cmd -MtModel facebook/nllb-200-distilled-600M   # smaller and faster
```

Further switches: `-WhisperModel`, `-QwenModel` (e.g. `Qwen/Qwen3-ASR-0.6B`),
`-QwenDeviceMap`, `-QwenDtype`, `-NemotronModel`.

**License note:** `facebook/nllb-200-3.3B` is under **CC-BY-NC-4.0** – free for private and
non-commercial projects, not for commercial use. If you want to translate commercially, use a
permissively licensed seq2seq model and switch the language scheme:

```powershell
# facebook/m2m100_418M (MIT) or an OPUS-MT model (CC-BY-4.0)
.\.venv\Scripts\python mt_server.py --model facebook/m2m100_418M --language-scheme iso --device cuda
```

`--language-scheme iso` passes ISO codes (`ja`, `de`) directly to the tokenizer; `flores` (default)
maps them to `jpn_Jpan` & co. The extension stays unchanged in both cases.

### 3.2 Speech-to-text (subtitles)

| Model | Parameters | Strengths | Use |
| --- | --- | --- | --- |
| **`large-v3-turbo`** *(Whisper, default)* | 809 M | best quality/latency ratio, ~8× faster than `large-v3` at almost the same accuracy, 99 languages | GPU (≥ 4 GB VRAM) or strong CPU with `int8` |
| **`Qwen3-ASR-0.6B`** | 600 M | 30 languages + 22 Chinese dialects, language ID, music/singing, streaming with vLLM | live subtitles with little VRAM, also solo singing |
| **`Qwen3-ASR-1.7B`** | 1.7 B | state of the art among open ASR models (vendor claim), robust with accents/noise | GPU with ≥ 6 GB, best quality per compute time |
| **`Nemotron-3.5-Transcribe-30B-A4B`** | 30 B MoE / ~4.3 B active | 4.71 % WER (EN) and 4.62 % (multilingual) on the Open ASR leaderboards, 40 languages, speaker assignment, word timestamps, style by instruction | strong GPU/server; when quality and speaker separation matter |
| **`distil-large-v3`** | 756 M | ~6× faster than `large-v3`, very accurate – but English only | English streams |
| **`parakeet-tdt-0.6b-v3`** | 600 M | top accuracy and speed for 25 European languages (NeMo toolchain required) | maximum efficiency on GPU |
| **`small`** / **`medium`** | 244 M / 769 M | frugal, CPU capable | hardware without a GPU |
| **Streaming Zipformer (`sherpa-onnx`)** | ~70–200 M | true incremental recognition with < 300 ms latency | when latency matters more than the last bit of accuracy |

Efficiency tips:

```powershell
# GPU, little VRAM
python stt_server.py --model large-v3-turbo --device cuda --compute-type int8_float16

# CPU only
python stt_server.py --model small --device cpu --compute-type int8 --cpu-threads 8

# Stabilise technical terms/names
python stt_server.py --initial-prompt "names, technical terms, product names, ..."
```

### 3.3 STT backends compared

The server chooses the backend with `--backend`; the extension stays unchanged and shows backend,
model and streaming status on connect.

| Backend | Model source | Latency | Streaming | Extra effort |
| --- | --- | --- | --- | --- |
| `whisper` | faster-whisper (local CTranslate2 weights) | low | segment-wise (VAD) | none, one `pip install` |
| `qwen3-asr` | `qwen-asr` (transformers or vLLM) | very low | **true** streaming with `--qwen-stream` (vLLM) | `qwen-asr[vllm]`, GPU recommended |
| `nemotron` | HTTP: NeMo-Speech.cpp, vLLM or NIM | medium–high | no (speech LLM delivers complete recordings) | separate server process |

#### Qwen3-ASR

[Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR) (Apache-2.0) recognises language and content in one
pass, including language ID. The streaming API is the only way to truly token-wise intermediate
results without recomputing the whole segment.

```powershell
# Installation (the vLLM variant brings streaming)
pip install -U "qwen-asr[vllm]"
pip install -U flash-attn --no-build-isolation      # optional, CUDA

# 1.7B, best result, streaming active
python stt_server.py --backend qwen3-asr `
    --qwen-model Qwen/Qwen3-ASR-1.7B --qwen-engine vllm --qwen-stream

# 0.6B, frugal, without vLLM (transformers), segment-wise
python stt_server.py --backend qwen3-asr `
    --qwen-model Qwen/Qwen3-ASR-0.6B --qwen-engine transformers --qwen-device-map cuda:0
```

Important flags: `--qwen-stream-chunk-sec 2.0` (chunk size of the streaming engine),
`--qwen-unfixed-chunks`/`--qwen-unfixed-tokens` (how much context may still be corrected at segment
end), `--qwen-max-new-tokens` (budget for long segments), `--qwen-attn flash_attention_2`.

Notes:

* Streaming is available **only** with `--qwen-engine vllm`. If `--qwen-stream` is combined with
  `transformers`, the server disables streaming with a warning.
* On native Windows practically only the `transformers` engine runs (vLLM needs Linux/WSL2).
  `/health` then reports `"streaming":false, "partials":true`. That does **not** mean there are no
  intermediate results – `streaming` only describes Qwen's token-wise API
  (`init_streaming_state`/`streaming_transcribe`), which according to the package only exists with
  vLLM. Instead the server recomputes the growing segment every `--partial-ms` and sends the result
  as `partial`; the extension replaces the line, so the subtitle grows along.

  Measured on an RTX 3090 (1.7B, transformers, 11-second speech sample, `tests/stt_client.py --realtime`):

  | Event | Timing |
  | --- | --- |
  | first `partial` | ≈ 1.6 s after speech starts |
  | interval between `partial`s | ≈ 1.1 s |
  | `final` after speech pause (`--silence-ms 500`) | ≈ 1.0 s after segment end |

  Fine tuning: `--silence-ms 350` delivers finals earlier (shorter segments, more lines),
  `--partial-ms 400` tighter updates – measured then ≈ 0.65 s interval (instead of 1.1 s) and ≈ 0.7 s
  to the final. Only makes sense as long as inference keeps up with the cadence. In the starter the
  switches are `-SilenceMs` and `-PartialMs`. True token streaming is only available with vLLM under
  WSL2; the gain over ~0.65 s refresh is small for subtitles.
* Language codes are mapped to the Qwen names (`de` → `German`, `zh-TW` → `Chinese`); unknown codes
  fall back to automatic detection.
* Without a GPU the `transformers` engine runs with `--qwen-device-map cpu` and `--qwen-dtype float32`,
  but is too slow for live subtitles.
* **Separate environment required:** `qwen-asr` pins `transformers==4.57.x` and pulls in Gradio,
  Pandas and Numba. In the same environment as the NMT server (transformers 5.x) this breaks the
  NLLB installation. Hence:

  ```powershell
  python -m venv .venv-qwen
  .\.venv-qwen\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu126
  .\.venv-qwen\Scripts\pip install -U qwen-asr
  .\.venv-qwen\Scripts\pip install webrtcvad-wheels websockets   # VAD + optional WS test path
  .\.venv-qwen\Scripts\python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B
  ```

  The first start downloads the model (~3.4 GB for 1.7B). If the download hangs at 0 bytes,
  `set HF_HUB_DISABLE_XET=1` helps – the Xet transport is blocked on some Windows setups.

#### Nemotron 3.5 Transcribe

[Nemotron 3.5 Transcribe](https://research.nvidia.com/labs/nemotron/NVIDIA-Nemotron-3.5-Transcribe/)
(OpenMDW-1.1) is a speech LLM: it transcribes complete recordings up to an hour, can assign speakers,
deliver word timestamps and control style via natural language.
**It does not support streaming** – the server explicitly reports `streaming_unsupported` for SALM
models. The local STT server therefore keeps cutting segments by VAD and sends them individually to
the Nemotron server.

```powershell
# Variant A: NeMo-Speech.cpp (GGUF, local, also CPU/small GPUs)
nemo-speech serve --asr-model models/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4.gguf --port 8080

# Variant B: vLLM / NIM with FP8 or BF16 checkpoint
#   see NVIDIA documentation; endpoint is /v1/chat/completions

# Client side
python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080 `
    --nemotron-model salm
```

**Controlling transcription style** – the instruction is the real quality feature of this model
(language model instead of pure acoustics):

```powershell
# Spell names and technical terms correctly
--nemotron-instruction "Transcribe with punctuation and capitalization. Context terms: CUDA, TensorRT, NVLink."

# Verbatim speech, including filler words
--nemotron-instruction "Audio transcription. Language: as spoken. Wording: verbatim, including fillers and repetitions. Formatting: punctuation and capitalization. Output: transcript only."

# Speaker tags (without asking for timestamps)
--nemotron-instruction "Transcribe this audio with punctuation and capitalization. Include all spoken words and verbal fillers. Put speaker tags <spk:0> <spk:1> <spk:2> <spk:3> on the transcription."
```

Further flags: `--nemotron-mode transcriptions` uses `POST /v1/audio/transcriptions`
(multipart WAV) instead of chat completions, `--nemotron-api-key` sets a bearer token,
`--nemotron-timeout` the HTTP timeout.

**Speaker recognition (speaker colours):** with `--nemotron-speakers` the server automatically
appends the tag instruction (if you have not set your own `--nemotron-instruction`), removes the tags
from the subtitle text and delivers the number as field `speaker` (1-based, `<spk:0>` → speaker 1):

```powershell
python stt_server.py --backend nemotron --nemotron-speakers --nemotron-url http://127.0.0.1:8080
```

In the subtitle every speaker line then gets a coloured bar on the left and a short label (`1`…`6`);
the colours are configured in the settings under **Speaker colours** (reset button included).
The server reports the capability in `/health` and in the `ready` event as `"speakerTags": true`.

### 3.4 Hardware: NVIDIA (CUDA), AMD (ROCm) and CPU

`start.cmd` and `start-all.ps1` ask PyTorch in the respective environment whether a GPU is usable
(`-Device auto`, default). ROCm reports in PyTorch the same way as CUDA – which is why the same call
works in both worlds. `-Device cpu` forces CPU, `-Device cuda` forces GPU.

| Component | NVIDIA (CUDA) | AMD (ROCm) | CPU only |
| --- | --- | --- | --- |
| **NMT/NLLB** (`mt_server.py`, PyTorch) | ✅ | ✅ Linux/WSL2 with ROCm PyTorch; Windows only with AMD nightly wheels | ✅ (float32, ~5–15× slower) |
| **Qwen3-ASR** (`--qwen-engine transformers`, PyTorch) | ✅ bfloat16 | ✅ bfloat16 (gfx9/gfx10/gfx11) | ⚠️ float32 only and clearly slower |
| **faster-whisper** (CTranslate2) | ✅ CUDA | ❌ **no ROCm** – CTranslate2 only knows CUDA and CPU | ✅ `int8` is usable |
| **Nemotron** (external server) | ✅ vLLM/NIM | ✅ vLLM ROCm under Linux | ✅ NeMo-Speech.cpp |
| Chat translation via **llama.cpp** | ✅ CUDA | ✅ HIP/Vulkan builds (also Windows) | ✅ |

**Installation with AMD GPU**

```powershell
# Linux / WSL2 with ROCm driver: PyTorch with ROCm wheels (official index)
install-models.cmd -Rocm                 # index https://download.pytorch.org/whl/rocm7.0
install-models.cmd -Rocm -RocmVersion rocm7.2

# Windows: PyTorch does not ship ROCm wheels for Windows. Two ways:
#   a) CPU operation (default when no NVIDIA GPU is found)
#   b) AMD's nightly index with Windows wheels (experimental, per GPU family)
install-models.cmd -AmdIndex https://rocm.nightlies.amd.com/v2/gfx110X-dgpu/
#   families: https://rocm.nightlies.amd.com/v2/ (gfx110X-dgpu = RX 7000, gfx1151 = Strix Halo, ...)

# Emergency exit: any custom index
install-models.cmd -TorchIndex https://download.pytorch.org/whl/rocm7.0
```

Without `-Rocm`/`-AmdIndex` the installer stays on the safe side: NVIDIA → CUDA 12.6, AMD under
Windows → CPU (with a note), otherwise CPU. For subtitles on an AMD card **Qwen3-ASR** is the right
choice (PyTorch), not faster-whisper (CTranslate2).

Notes:

* **Intermediate results are off by default.** Every partial segment would be a complete call of the
  30B model. With `--nemotron-partials` they can be forced (expensive).
* According to the server a segment may be 20 ms to 1 hour long; the VAD delivers ≤ 12 s.
* For "who said what" in live chat, request speaker tags in the instruction yourself; the
  timestamp/speaker options of `/v1/chat/completions` are designed for complete recordings.
* Without a running server the STT server answers on start with a clear message, and the subtitles
  show the error instead of staying silent.

---

## 4. Usage

**Chat:** messages appear with their translation below (blue bar). The pill in the chat header turns
it on/off; in the settings there is also "Show translation only".

**Sending:** type into the chat box → **Enter**. Flow:

1. The text is translated into the configured chat language.
2. It is written into the input box (via a real `paste` event, so YouTube picks up its internal field
   value – and with it the send button) and – if *"Send right after translating"* is active – sent
   automatically; alternatively use the send icon.
3. If sending fails, the translated text stays in the box: a second Enter sends it (it is not
   translated again). A hint badge names the stage that failed.
4. If translation failed or the field does not accept the text, your original is back in the box and
   you decide yourself.

**Translation style:** in the settings (section *Local model*) you set how freely the LLM may phrase
things – each stage has its own cache, switching takes effect immediately:

* **Natural** (default) – tone, politeness level, slang and laughter are preserved ("草" → "lol").
* **Neutral** – matter-of-fact and fluent, without slang or emotion insertions.
* **Strict** – literal and as close to the original as possible, also for laughter and filler words.
* **Cold** – literal and emotionless, like machine translation.

The style applies to LLM providers only (Ollama, OpenAI-compatible); the NMT server (NLLB/M2M)
ignores it.

**Subtitles:** two presentations, switchable in the settings:

* **Floating window** (default): a small bubble with a header. Drag the header to move it, the bottom
  right corner resizes it, double-clicking the header resets the position. Position and size go into
  `settings.sttWindow` and apply to all streams; after a window size change it is automatically
  pulled back on screen (at least 56 px stay grabbable).
* **Banner**: classic above or below the player.

In both cases the last lines remain as history (default 5, adjustable 1–9): newest line at the bottom
and fully opaque, older ones fade. Translation is large, original optionally small below it.
Intermediates run into the open line and are translated after ~0.4 s; the final result closes it.
Without new subtitles the overlay disappears after 20 s (adjustable, `0` = never).

---

## 5. Project structure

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
  backends/base.py       backend interface (segment and streaming path)
  backends/whisper_backend.py     faster-whisper
  backends/qwen3_asr_backend.py   Qwen3-ASR (transformers/vLLM, native streaming)
  backends/nemotron_backend.py    Nemotron 3.5 Transcribe (HTTP: NeMo-Speech.cpp/vLLM/NIM)
  tests/                 unittest suite (backends, MT server, both pipeline paths)
  tests/stt_client.py    manual HTTP client for WAV files
  requirements.txt
  requirements-qwen3-asr.txt
  requirements-mt.txt
tests/                    Node tests of the extension (STT bridge, history, rendering, languages)
logo.png                  source logo (icon generation)
make-icons.ps1            generates extension/icons/icon-*.png from logo.png
install-models.ps1        one-click installer (environments, packages, models)
install-models.cmd        double-click wrapper for it
setup.ps1                 analysis + selection menu, writes ytlt.config.json
setup.cmd                 double-click wrapper for it
start.ps1                 quick start (checks installation, starts servers, -Stop stops them)
start.cmd                 double-click wrapper for it
build-extension.ps1       builds the installable ZIP into web-ext-artifacts/
sign-extension.ps1        signs the extension at addons.mozilla.org (web-ext sign)
sign-extension.cmd        double-click wrapper for it
```

### Extending interface languages

All visible texts live in `extension/shared/i18n.js` under one key per language.
To add a language:

1. Add a block to `MESSAGES` (all keys of the `de` block) and add the code to `LOCALES`.
2. Add the display name to `NATIVE` (appears in the dropdown).
3. Check with `node --test tests\\i18n.test.mjs` – the test reports missing or extra keys, empty
   texts and differing placeholders.

Language names in dropdowns come from `Intl.DisplayNames`, so they do not need to be translated.

Tests run without model weights:

```powershell
python -m unittest discover -s server/tests      # server: backends, transports, pipeline
node --test tests\*.test.mjs                     # extension: bridge, history, rendering
```

### Protocol to the STT server (HTTP)

| Direction | Endpoint / content |
| --- | --- |
| Client → Server | `POST /session` → `{"id":"…","type":"ready","backend":"qwen3-asr","model":"Qwen/Qwen3-ASR-1.7B","streaming":false,"sampleRate":16000}` |
| Client → Server | `POST /session/{id}/audio` – body: raw PCM bytes (s16le, mono, 16 kHz), about 240 ms per call |
| Client → Server | `POST /session/{id}/config` – `{"language":"ja"}` |
| Client → Server | `POST /session/{id}/flush` – finish the current segment |
| Client → Server | `GET /session/{id}/events?since=N&wait=10` – long poll → `{"events":[…],"next":M}` |
| Client → Server | `DELETE /session/{id}` – ends the session (otherwise it expires after 90 s without audio) |
| Server → Client | events as before: `{"type":"partial","text":"…","lang":"ja"}`, `{"type":"final","text":"…","lang":"ja","duration":2.4}`, `{"type":"error","message":"…"}`. With speaker recognition additionally `"speaker": 2` (1-based) |

The WebSocket path `ws://127.0.0.1:8765/stream` remains for custom test clients (same JSON messages
as before), but is no longer used by the extension.

### Protocol to the NMT server

| Direction | Message |
| --- | --- |
| Client → Server | `{"texts":["…"],"source":"ja","target":"de"}` (codes as ISO-639-1 or FLORES-200) |
| Server → Client | `{"translations":["…"],"source":"jpn_Jpan","target":"deu_Latn","ms":42}` |
| Server → Client | `{"ok":true,"model":"facebook/nllb-200-3.3B","device":"cuda","languages":202}` (`GET /health`) |

Empty lines are passed through in place, not sent to the model and not counted as errors.

---

## 6. Privacy

* All translation requests go to the URL you configured – by default `http://127.0.0.1:11434`.
* For targets outside `localhost`/`127.0.0.1` the extension **explicitly** asks for a host permission
  (optional, revocable at any time).
* No analytics data is collected; `data_collection_permissions.required = ["none"]`.
* Audio is only transmitted while subtitles are active, and only to your local STT server.

---

## 7. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| "Translation failed" on every message | Model not loaded or base URL wrong. Use **Test connection** in the settings. With Ollama: check `ollama ps`. |
| First response takes 10–30 s | The model is being loaded first. Raise `keep_alive` (`2h`) or talk to the model once beforehand. |
| `Provider HTTP 404` | With Ollama the URL must point to `/api/chat` (the extension does that automatically), with OpenAI-compatible servers to `/v1/chat/completions`. Wrong *interface* selected? |
| Send lands as the original | The extension could not trigger the send button – a second Enter sends the already translated text (it is not translated again). |
| "NMT HTTP 503" | `mt_server.py` is not running yet or the model is not loaded. Check `http://127.0.0.1:8766/health`. |
| "Unknown target language" | The code has no FLORES equivalent. Available codes: `python -c "from nllb_languages import supported_iso_codes; print(supported_iso_codes())"` in the `server` folder. |
| NLLB translates Japanese wrongly/empty | Set the source language in the settings explicitly to `ja`; `auto` often guesses wrong on short lines. |
| "STT not available: …" | STT server not running or `sttUrl` wrong. Check `http://127.0.0.1:8765/health` in the browser. |
| "STT server is too old – please restart stt_server.py" | The server process is still running a version without `/session` endpoints. Close the server window and restart. |
| Overlay stuck at "Connecting to local STT server …" | Server replies do not reach the content script. Check the browser console for `[YTLT]` errors; reload the extension (the bridge uses the port, not `tabs.sendMessage`). |
| Server log full of `Invalid HTTP request received` | A TLS ClientHello is arriving: a `ws://` connection was upgraded to `wss://`. The extension uses HTTP since 1.3.0; switch old versions or your own scripts to `http://…`. |
| `qwen-asr missing` on start | `pip install -U "qwen-asr[vllm]"` (streaming) or `pip install -U qwen-asr` (transformers) in the server's venv. |
| Qwen3-ASR starts with `CUDA out of memory` | Use `--qwen-engine transformers --qwen-device-map cpu --qwen-dtype float32` or the 0.6B model. |
| `Streaming is only available with the vLLM engine` | `--qwen-stream` only makes sense together with `--qwen-engine vllm`; without vLLM recognition runs segment-wise. |
| `Server … does not respond` (Nemotron) | Start the Nemotron server: `nemo-speech serve --asr-model <gguf> --port 8080`, then check `--nemotron-url`. |
| Nemotron delivers empty subtitles | Check the instruction (one task per instruction) and set `--language` – short or rare languages are otherwise misdetected. |
| Nemotron subtitles lag behind | Intermediates are intentionally off. Only enable `--nemotron-partials` with enough GPU power. |
| Subtitles arrive late | Lower `--silence-ms` (e.g. 350) and `--partial-ms`; on GPU use `--compute-type float16`. |
| Subtitles missing in fullscreen | Should work automatically (overlay moves into the fullscreen element). On very old Firefox versions reload the page. |
| Umlauts broken in the console | Windows codepage: `chcp 65001` before starting the STT server. |
| Interface stays German | Choose the language in the settings under **Interface & language** ("Automatic" follows the browser language). Old installations lack the value – save once. |
| `install-models.cmd` aborts with "Kein Python 3 gefunden" | Install Python 3.11/3.12 from python.org and tick *Add python.exe to PATH*; then reopen the window. |
| `start.cmd` reports "Installation unvollstaendig" | Run `install-models.cmd` first (creates `server\.venv` and `server\.venv-qwen`). |
| Ports 8765/8766 in use | Close old server windows or run `start.cmd -Stop`; then restart. |
| AMD GPU still uses CPU | PyTorch only recognises ROCm with a ROCm build: `install-models.cmd -Rocm` (Linux/WSL2) or `-AmdIndex …` (Windows). Verify with `server\.venv\Scripts\python.exe -c "import torch; print(torch.cuda.is_available(), torch.version.hip)"`. |

---

## 8. Known limits

* **YouTube DOM**: the extension hooks into the live-chat renderers (`yt-live-chat-*`). If YouTube changes the structure, an update may be needed.
* **Very fast chats**: above ~10 messages/second the model latency limits the display; the LRU cache absorbs repetitions.
* **Music/silence**: Whisper hallucinations ("Untertitel der Amara.org-Community") are filtered, `[Musik]` markers deliberately suppressed. Qwen3-ASR does recognise singing, but only translates the recognised text.
* **Nemotron is not a streaming model**: it transcribes complete recordings, so subtitles appear at segment end only (or earlier and more expensive with `--nemotron-partials`).
* **Backend choice is static**: the backend is fixed when the STT server starts (`--backend`); changing it requires a restart.
* **Firefox only**: Manifest V3 with event page (`background.scripts`). Chromium requires a service-worker port.
* **No TTS**: text is displayed only, there is no speech output.

---

## AI disclosure

This extension was written 100% by DeepSeek AI.
