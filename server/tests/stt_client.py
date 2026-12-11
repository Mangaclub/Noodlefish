"""Manueller Testclient: schickt eine WAV-Datei als 16-kHz-PCM an den STT-Server.

Nutzt denselben HTTP-Transport wie die Erweiterung (POST /session, Audio per POST,
Ereignisse per Long-Poll), damit sich die Kette ohne YouTube pruefen laesst:

    # im venv des Servers (.venv oder .venv-qwen)
    python tests/stt_client.py sample.wav
    python tests/stt_client.py sample.wav http://127.0.0.1:8765 ja
    python tests/stt_client.py sample.wav --realtime     # Takt wie im Livestream

Jede WAV-Datei mit 16/24 Bit und beliebiger Samplerate funktioniert (wird auf 16 kHz
heruntergerechnet). Jede Ausgabezeile nennt den Zeitpunkt, damit sich Latenz und Takt
der Zwischenergebnisse ablesen lassen.
"""

import json
import sys
import time
import urllib.error
import urllib.request
import wave

import numpy as np

FRAME_SAMPLES = 320  # 20 ms bei 16 kHz
BATCH_FRAMES = 12  # ~240 ms pro Upload


def load_pcm16k(path: str) -> np.ndarray:
    """Liest eine WAV-Datei und gibt mono 16-kHz-PCM als int16 zurueck."""
    with wave.open(path, "rb") as handle:
        rate = handle.getframerate()
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        frames = handle.readframes(handle.getnframes())

    if width == 2:
        audio = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    elif width == 3:
        raw = np.frombuffer(frames, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        merged = raw[:, 0] | (raw[:, 1] << 8) | (raw[:, 2] << 16)
        merged = np.where(merged >= 0x800000, merged - 0x1000000, merged)
        audio = (merged / 8388608.0).astype(np.float32)
    else:
        raise SystemExit(f"Nicht unterstuetzte Sample-Breite: {width} Byte (erwartet 2 oder 3)")

    if channels > 1:
        audio = audio.reshape(-1, channels).mean(axis=1)

    if rate != 16000:
        step = rate / 16000.0
        index = (np.arange(int(len(audio) / step)) * step).astype(np.int64)
        audio = audio[index]

    return (np.clip(audio, -1.0, 1.0) * 32767).astype(np.int16)


def request_json(url: str, method: str = "GET", body: bytes = b"") -> dict:
    request = urllib.request.Request(url, data=body or None, method=method)
    if body:
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        payload = exc.read().decode("utf-8") or "{}"
        raise SystemExit(f"HTTP {exc.code} bei {method} {url}: {payload}") from None


def post_audio(base: str, session_id: str, chunk: np.ndarray) -> None:
    request = urllib.request.Request(
        f"{base}/session/{session_id}/audio", data=chunk.tobytes(), method="POST"
    )
    request.add_header("Content-Type", "application/octet-stream")
    with urllib.request.urlopen(request, timeout=30) as response:
        response.read()


class Emitter:
    """Druckt Ereignisse mit Zeitstempel und sammelt die finalen Texte."""

    def __init__(self) -> None:
        self.since = 0
        self.finals: list = []
        self.started = time.time()

    def drain(self, base: str, session_id: str, wait: float) -> bool:
        payload = request_json(f"{base}/session/{session_id}/events?since={self.since}&wait={wait}")
        self.since = payload.get("next", self.since)
        done = False
        for event in payload.get("events", []):
            kind = event.get("type")
            stamp = f"t+{time.time() - self.started:5.1f}s"
            if kind in ("partial", "final"):
                print(f"  {stamp} | {kind:7} | {event.get('text')} [{event.get('lang')}]")
                if kind == "final":
                    self.finals.append(event.get("text", ""))
                    done = True
            elif kind == "error":
                print(f"  {stamp} | error   | {event.get('message')}")
        return done


def main() -> None:
    args = [item for item in sys.argv[1:] if not item.startswith("--")]
    if not args:
        raise SystemExit(__doc__)
    realtime = "--realtime" in sys.argv

    path = args[0]
    base = (args[1] if len(args) > 1 else "http://127.0.0.1:8765").rstrip("/")
    if base.startswith("ws://"):
        base = "http://" + base[len("ws://") :]
    language = args[2] if len(args) > 2 else ""

    pcm = load_pcm16k(path)
    print(
        "PCM-Samples:",
        pcm.size,
        "Dauer:",
        round(pcm.size / 16000, 2),
        "s | Takt:",
        "Echtzeit" if realtime else "so schnell wie moeglich",
    )

    created = request_json(f"{base}/session", method="POST")
    print("ready:", json.dumps(created, ensure_ascii=False))
    session_id = created["id"]

    if language:
        body = json.dumps({"language": language}).encode("utf-8")
        print("config:", request_json(f"{base}/session/{session_id}/config", method="POST", body=body))

    emitter = Emitter()
    step = FRAME_SAMPLES * BATCH_FRAMES
    try:
        for offset in range(0, pcm.size, step):
            post_audio(base, session_id, pcm[offset : offset + step])
            emitter.drain(base, session_id, wait=0)
            if realtime:
                time.sleep(step / 16000.0)

        request_json(f"{base}/session/{session_id}/flush", method="POST")
        deadline = time.time() + 25
        while time.time() < deadline:
            if emitter.drain(base, session_id, wait=2):
                break
    finally:
        request_json(f"{base}/session/{session_id}", method="DELETE")

    print("TRANSCRIPT:", " ".join(emitter.finals))


if __name__ == "__main__":
    main()
