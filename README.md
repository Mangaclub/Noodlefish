<p align="center">
  <img src="logo.png" width="200" alt="Noodlefish">
</p>

# 🐟 Noodlefish – YouTube Live-Chat Translator (local)

> 🇩🇪 Deutsch: [README.de.md](README.de.md)

**Noodlefish** translates YouTube live chats into your language – completely locally on your own
computer. No cloud, no account, no API key, nothing is uploaded. You can also type in your own
language and Noodlefish sends your message in the stream's language. Optionally it shows live
subtitles that transcribe and translate what is being said in the stream.

Download: [Releases](../../releases) · Report a problem: [Issues](../../issues)

---

## In action

![Noodlefish in action](assets/in-action-screenshot.png)

<video src="https://github.com/user-attachments/assets/d5b6ece1-0f78-46ef-948b-f8599f2992e8" controls width="820"></video>

🎬 [Open the demo video in a new tab](https://github.com/user-attachments/assets/d5b6ece1-0f78-46ef-948b-f8599f2992e8)

---

## What it does

| | |
| --- | --- |
| 💬 **Chat translated** | Every live-chat message appears in your language, right under the original. |
| ⌨️ **Write in your language** | Type in German, press Enter – the stream receives it in Japanese (or whatever the chat speaks). |
| 🎧 **Live subtitles** | The stream audio is transcribed and translated while you watch, about a second behind. |
| 🎨 **Speakers coloured** | If the speech model recognises voices, every speaker gets their own colour and number – colours 1–6 are yours to pick. |
| 🪟 **Your own window** | The subtitle window can be dragged and resized anywhere, with a reading history that fades instead of vanishing. |
| 🎚️ **Tone you choose** | Natural keeps slang and laughter, neutral stays matter-of-fact, strict and cold translate literally. |
| 🌍 **9 interface languages** | German, English, Spanish, French, Portuguese, Russian, Japanese, Korean, Chinese. |
| 🎛️ **Runs on your own PC** | Works with the included local translation server or with Ollama, llama.cpp, LM Studio and vLLM. |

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
   icon ⚙ → **Install Add-on From File…**, pick that `.xpi`.
6. Open any YouTube live stream, press **F5**, and click the Noodlefish icon in the toolbar → **Settings**:
   - **Interface**: `NMT server (NLLB)` – the base URL fills itself in → **Test connection** (should
     report a green OK).
   - **Language in the stream**: e.g. Japanese · **Target language for me**: German.
   - **Live subtitles**: tick **Enable subtitles**.
   - Click **Save**.
7. That's it! From now on just double-click **`start.cmd`** and reload your stream.

Want nicer chat translations (slang, laughter)? Install [Ollama](https://ollama.com), run
`ollama pull gemma3:4b`, then in Settings choose **Interface: Ollama** and model `gemma3:4b` – there you
also find the translation style (natural / neutral / strict / cold). Tip: in `setup.cmd` under
**[6] Text translation** choose *Ollama / own server* – then the NMT server is not started at all and
frees its VRAM.

The double-click files are for Windows. On Linux/macOS the two Python servers can be started manually –
see [DEVELOPMENT.md](DEVELOPMENT.md).

---

## What you need

* **Windows 10/11** for the double-click installer and starter.
* **Firefox 140 or newer**.
* **Python 3.11 or 3.12** from python.org (*Add python.exe to PATH*).
* **About 16 GB free disk space** for the standard models. The installer also offers a lean set
  (around 4 GB) for smaller machines.
* A GPU is not required, but a graphics card makes translations and subtitles much faster.

---

## Using Noodlefish

**Chat:** open any YouTube live stream. Translated messages appear right under the original with a blue
bar. In the chat header there are two small pill switches, **AN** = on / **AUS** = off:

* **🌐 AN/AUS** – translates incoming chat messages (off: messages are shown only in the original).
* **⇄ AN/AUS** – translates your own messages before sending (off: your text is sent unchanged).

Hover a switch to see a tooltip. The toolbar popup has the same switches plus live subtitles.

**Writing messages:** type into the chat box in your language and press **Enter**. Noodlefish translates
your text into the stream's language and puts it into the chat. If *Send right after translating* is
off, the translated text stays in the box – press Enter again to send it (it is not translated twice).

**Live subtitles:** tick **Enable subtitles** in the settings while a stream is open. The subtitles
appear in a small, movable window – drag the header to move it, drag the bottom-right corner to resize,
double-click the header to reset the position. In the settings you can switch to a classic banner above
or below the player instead. Older lines stay visible and fade: 5 lines by default, adjustable from 1 to
9. Without new subtitles the overlay hides itself after 20 seconds (adjustable, `0` = never).

**In the settings you can also change:**

* **Interface language** – German, English, Spanish, French, Portuguese (BR), Russian, Japanese, Korean, Chinese.
* **Your language** (what you read) and **stream language** (what the chat speaks).
* **Translation style** – Natural, Neutral, Strict or Cold. Applies to chat models like Ollama; the
  included NMT server always translates literally.
* **Subtitle look** – font size, history length, auto-hide, position and size.
* **Speaker colours** – colours for speakers 1–6 when the speech model recognises speakers.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Translation failed" on every message | The servers may still be starting. Double-click `start.cmd`, wait a minute and click **Test connection** in the settings. |
| First answer takes 10–30 seconds | The model is being loaded on first use. Wait and try again. |
| Chat is not translated after a browser restart | Start the servers again: double-click `start.cmd`, then reload the YouTube tab. |
| Ports 8765 / 8766 are already in use | An old server is still running. Run `start.cmd -Stop`, then `start.cmd`. |
| Subtitles do not appear | Tick **Enable subtitles** in the settings and make sure the stream is playing sound. |
| Interface stays German (or another language) | Pick your language under *Interface & language* in the settings and click **Save**. |
| Everything is very slow | Choose the lean or CPU set in the installer (option 2 or 5), or use a graphics card. |
| You want to stop the servers | Run `start.cmd -Stop`, or simply close the two server windows. |

Still stuck? Open an issue: [Issues](../../issues).

---

## Privacy

Chat text and stream audio only go to `127.0.0.1` (your own computer) or to a server you configured
yourself. No telemetry, no analytics, no accounts, no cloud. The extension has permission to talk to
YouTube; other addresses are only allowed after you explicitly approve them.

---

## More

* Downloads: [Releases](../../releases) – download the `noodlefish-<version>.xpi` file and install it
  as described above.
* Technical documentation for contributors: [DEVELOPMENT.md](DEVELOPMENT.md)
* License: [Apache-2.0](LICENSE)

## AI disclosure

This extension was written 100% by DeepSeek AI.
