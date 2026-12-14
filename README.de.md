<p align="center">
  <img src="logo.png" width="200" alt="Noodlefish">
</p>

# 🐟 Noodlefish – YouTube Live-Chat Übersetzer (lokal)

> 🇬🇧 English: [README.md](README.md)

**Noodlefish** übersetzt YouTube-Live-Chats in deine Sprache – komplett lokal auf deinem eigenen
Rechner. Keine Cloud, kein Konto, kein API-Key, nichts wird hochgeladen. Du kannst auch in deiner
Sprache schreiben, Noodlefish schickt deine Nachricht in der Sprache des Streams ab. Optional
blendet es Live-Untertitel ein, die das Gesprochene im Stream transkribieren und übersetzen.

Download: [Releases](../../releases) · Problem melden: [Issues](../../issues)

---

## In Aktion

![Noodlefish in Aktion](assets/in-action-screenshot.png)

<video src="https://github.com/user-attachments/assets/d5b6ece1-0f78-46ef-948b-f8599f2992e8" controls width="820"></video>

🎬 [Demo-Video in neuem Tab öffnen](https://github.com/user-attachments/assets/d5b6ece1-0f78-46ef-948b-f8599f2992e8)

---

## Was es kann

| | |
| --- | --- |
| 💬 **Chat übersetzt** | Jede Live-Chat-Nachricht erscheint in deiner Sprache, direkt unter dem Original. |
| ⌨️ **Schreib in deiner Sprache** | Du tippst auf Deutsch, drückst Enter – der Stream bekommt die Nachricht auf Japanisch (oder in der Sprache, die im Chat gesprochen wird). |
| 🎧 **Live-Untertitel** | Das Audio des Streams wird während des Zuschauens transkribiert und übersetzt, etwa eine Sekunde hinterher. |
| 🎨 **Sprecher farbig** | Erkennt das Sprachmodell Stimmen, bekommt jeder Sprecher eine eigene Farbe und Nummer – die Farben 1–6 wählst du selbst. |
| 🪟 **Dein eigenes Fenster** | Das Untertitel-Fenster lässt sich frei verschieben und in der Größe ändern, mit einem Verlauf, der blasser wird statt zu verschwinden. |
| 🎚️ **Ton nach Wahl** | Natürlich erhält Slang und Lachen, Neutral bleibt sachlich, Strikt und Kalt übersetzen wörtlich. |
| 🌍 **9 Oberflächensprachen** | Deutsch, Englisch, Spanisch, Französisch, Portugiesisch, Russisch, Japanisch, Koreanisch, Chinesisch. |
| 🎛️ **Läuft auf deinem PC** | Funktioniert mit dem mitgelieferten lokalen Übersetzungs-Server oder mit Ollama, llama.cpp, LM Studio und vLLM. |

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
   **Add-on aus Datei installieren** → die `.xpi` auswählen.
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
auch den Übersetzungsstil (Natürlich / Neutral / Strikt / Kalt). Tipp: in `setup.cmd` unter
**[6] Text-Übersetzung** *Ollama / eigener Server* wählen – dann startet der NMT-Server gar nicht mehr
mit und der VRAM bleibt frei.

Die Doppelklick-Dateien sind für Windows. Auf Linux/macOS lassen sich die beiden Python-Server von Hand
starten – siehe [DEVELOPMENT.md](DEVELOPMENT.md).

---

## Was du brauchst

* **Windows 10/11** für Installer und Starter mit Doppelklick.
* **Firefox 140 oder neuer**.
* **Python 3.11 oder 3.12** von python.org (*Add python.exe to PATH*).
* **Rund 16 GB freien Speicherplatz** für die Standard-Modelle. Der Installer bietet auch ein schlankes
  Set (etwa 4 GB) für kleinere Rechner an.
* Eine Grafikkarte ist nicht Pflicht – mit GPU sind Übersetzungen und Untertitel aber deutlich schneller.

---

## Bedienung

**Chat:** Öffne einen beliebigen YouTube-Livestream. Übersetzte Nachrichten erscheinen mit einem blauen
Balken direkt unter dem Original. In der Chat-Kopfzeile sitzen zwei kleine Pill-Schalter, **AN** = ein / **AUS** = aus:

* **🌐 AN/AUS** – übersetzt eingehende Chat-Nachrichten (aus: Nachrichten erscheinen nur im Original).
* **⇄ AN/AUS** – übersetzt deine eigenen Nachrichten vor dem Senden (aus: dein Text wird unverändert gesendet).

Fahr mit der Maus über einen Schalter, um den Tooltip zu sehen. Im Popup der Toolbar gibt es dieselben Schalter plus Live-Untertitel.

**Nachrichten schreiben:** Tippe in deiner Sprache ins Chat-Feld und drücke **Enter**. Noodlefish
übersetzt deinen Text in die Sprache des Streams und setzt ihn in den Chat. Ist *Nach der Übersetzung
direkt senden* aus, bleibt der übersetzte Text im Eingabefeld stehen – ein weiteres Enter sendet ihn
(er wird nicht doppelt übersetzt).

**Live-Untertitel:** Hake in den Einstellungen **Untertitel aktivieren** an, während ein Stream läuft.
Die Untertitel erscheinen in einem kleinen, frei verschiebbaren Fenster – am Kopf ziehen verschiebt es,
unten rechts lässt es sich skalieren, Doppelklick auf den Kopf setzt die Position zurück. In den
Einstellungen kannst du stattdessen ein klassisches Banner über oder unter dem Player wählen. Ältere
Zeilen bleiben stehen und werden blasser: Standard sind 5 Zeilen, einstellbar von 1 bis 9. Ohne neue
Untertitel verschwindet die Einblendung nach 20 Sekunden (einstellbar, `0` = nie).

**In den Einstellungen kannst du außerdem ändern:**

* **Sprache der Oberfläche** – Deutsch, Englisch, Spanisch, Französisch, Portugiesisch (BR), Russisch, Japanisch, Koreanisch, Chinesisch.
* **Deine Sprache** (was du liest) und **Sprache im Stream** (was der Chat spricht).
* **Übersetzungsstil** – Natürlich, Neutral, Strikt oder Kalt. Gilt für Chat-Modelle wie Ollama; der
  mitgelieferte NMT-Server übersetzt immer wörtlich.
* **Aussehen der Untertitel** – Schriftgröße, Verlauf, Ausblenden, Position und Größe.
* **Sprecherfarben** – Farben für Sprecher 1–6, wenn das Sprachmodell Sprecher erkennt.

---

## Wenn etwas nicht klappt

| Problem | Lösung |
| --- | --- |
| „Übersetzung fehlgeschlagen“ bei allen Nachrichten | Die Server starten vielleicht noch. Doppelklick auf `start.cmd`, eine Minute warten und in den Einstellungen **Verbindung testen**. |
| Die erste Antwort dauert 10–30 Sekunden | Das Modell wird beim ersten Mal geladen. Kurz warten und noch einmal versuchen. |
| Chat wird nach einem Browser-Neustart nicht übersetzt | Server neu starten: Doppelklick auf `start.cmd`, dann den YouTube-Tab neu laden. |
| Ports 8765 / 8766 sind schon belegt | Ein alter Server läuft noch. `start.cmd -Stop` ausführen, dann `start.cmd`. |
| Untertitel erscheinen nicht | In den Einstellungen **Untertitel aktivieren** anhaken und prüfen, ob der Stream Ton spielt. |
| Oberfläche bleibt deutsch (oder in einer anderen Sprache) | In den Einstellungen unter *Oberfläche & Sprache* die Sprache wählen und **Speichern** klicken. |
| Alles ist sehr langsam | Im Installer das schlanke oder das CPU-Set wählen (Option 2 oder 5) oder eine Grafikkarte nutzen. |
| Server beenden | `start.cmd -Stop` ausführen oder einfach die zwei Serverfenster schließen. |

Klappt trotzdem etwas nicht? Issue öffnen: [Issues](../../issues).

---

## Datenschutz

Chat-Text und Stream-Audio gehen ausschließlich an `127.0.0.1` (deinen eigenen Rechner) oder an einen
Server, den du selbst eingestellt hast. Keine Telemetrie, keine Auswertung, keine Konten, keine Cloud.
Die Erweiterung darf nur mit YouTube sprechen; andere Adressen erst, nachdem du ausdrücklich zugestimmt
hast.

---

## Mehr

* Downloads: [Releases](../../releases) – lade die Datei `noodlefish-<version>.xpi` herunter und
  installiere sie wie oben beschrieben.
* Technische Doku für Entwickler: [DEVELOPMENT.md](DEVELOPMENT.md)
* Lizenz: [Apache-2.0](LICENSE)

## KI-Hinweis

Diese Erweiterung wurde zu 100 % von DeepSeek AI geschrieben.
