<p align="center">
  <img src="logo.png" width="200" alt="Noodlefish">
</p>

# 🐟 Noodlefish

**Understand and join YouTube live streams in any language - everything runs on your own PC.**

No cloud, no account, no API key, nothing uploaded.

---

## What it does

| | |
| --- | --- |
| 💬 **Chat translated** | Every live-chat message appears in your language, right under the original. |
| ⌨️ **Write in your language** | Type in German, press Enter - the stream receives it in Japanese (or whatever the chat speaks). |
| 🎧 **Live subtitles** | The stream audio is transcribed and translated while you watch, in about a second. |
| 🎨 **Speakers coloured** | If the speech model recognises voices, every speaker gets their own colour and number - colours 1-6 are yours to pick. |
| 🪟 **Your own window** | The subtitle window can be dragged and resized anywhere, with a reading history that fades instead of vanishing. |
| 🌍 **9 interface languages** | German, English, Spanish, French, Portuguese, Russian, Japanese, Korean, Chinese. |
| 🎛️ **Whatever model you have** | Local NLLB server, llama.cpp, LM Studio, vLLM or Ollama. |

---

## Install

Everything below is also available as a window - **Noodlefish Studio** (`studio.cmd`, or `./studio.sh` on
Linux): system check, model selection, download, start/stop. It needs Rust once to build
(`rustup.rs`), no PowerShell.

1. **Python 3.11/3.12** with *Add python.exe to PATH*, and Firefox 128+.
2. **Models + environments** - double-click:
   ```powershell
   install-models.cmd        # asks first: standard (16 GB), lean (4 GB) or CPU set
   ```
   Enter = standard: NLLB-200-3.3B (text) + Qwen3-ASR-1.7B (speech). Other sizes, or only one of
   the two, are one keypress away; `-DryRun` shows what would be downloaded.
3. **Extension** - Firefox -> `about:debugging#/runtime/this-firefox` -> *Load Temporary Add-on...* -> `extension/manifest.json`.

## Start

```powershell
setup.cmd     # checks your PC, lets you pick device/backend/language, starts the servers
start.cmd     # next time: start straight away
start.cmd -Stop
```

`setup.cmd` shows what your machine can do:

```
   nvidia               NVIDIA GeForce RTX 3090 (24,0 GB)
   PyTorch (.venv)      2.14.1+cu126 - CUDA 12.6 - GPU bereit
   Qwen3-ASR-1.7B       im Hugging-Face-Cache
   Empfehlung           auto + qwen3-asr
```

Then open a live stream and reload the tab. In the extension settings pick **two languages**: the one you
read (chat + subtitles) and the one of the stream (what you send). Done.

---

## Models

| Job | Model | Note |
| --- | --- | --- |
| Text | **NLLB-200-3.3B** | 200 languages, made for short chat lines |
| Speech | **Qwen3-ASR-1.7B** | best for Japanese/Korean/Chinese, fast on a normal GPU |
| Speech (CPU) | **faster-whisper large-v3-turbo** | int8, no GPU needed |
| Speech + speakers | **Nemotron 3.5 Transcribe** | emits speaker tags (own server needed, `--nemotron-speakers`) |

Runs on NVIDIA (CUDA), AMD (ROCm, Linux/WSL2) or CPU. `setup.cmd` tells you which one is active -
nothing has to be configured by hand.

---

## Privacy

Chat text and audio go to `127.0.0.1` and nowhere else. No telemetry, no accounts, no remote config.

## More

Full documentation, all flags, protocols and troubleshooting: **[README.de.md](README.de.md)** (German).
License: [Apache-2.0](LICENSE).