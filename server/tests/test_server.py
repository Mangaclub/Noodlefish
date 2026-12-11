"""Integrationstests des STT-Servers mit Backend-Attrappen.

Prüft beide Transporte: HTTP (das nutzt die Erweiterung, weil Firefox ws:// aus
Erweiterungen auf wss:// hochstuft) und WebSocket (Testclients). Abgedeckt sind
der segmentweise Pfad (Whisper/Nemotron) und der native Streaming-Kanal
(Qwen3-ASR mit vLLM).

Aufruf:  python -m unittest discover -s server/tests
"""

from __future__ import annotations

import asyncio
import json
import pathlib
import socket
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
from typing import List, Optional

import numpy as np

SERVER_DIR = pathlib.Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

import stt_server  # noqa: E402
from backends.base import SegmentResult, SttBackend, StreamSession  # noqa: E402


def tone(duration_s: float, amplitude: float) -> np.ndarray:
    total = int(16000 * duration_s)
    t = np.arange(total) / 16000.0
    return (np.sin(2 * np.pi * 220 * t) * amplitude * 32767).astype(np.int16)


class SegmentBackend(SttBackend):
    """Attrappe im Stil von Whisper/Nemotron: transkribiert komplette Segmente."""

    name = "segment-fake"
    model_name = "test-model"

    def __init__(self, partials: bool = True) -> None:
        self.partials = partials
        self.calls: List[tuple] = []

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        self.calls.append((pcm.size, language, final))
        return SegmentResult(text="final text" if final else "partial text", language=language or "auto")


class FakeStreamSession(StreamSession):
    def __init__(self) -> None:
        self.text = ""

    def feed(self, pcm: np.ndarray) -> Optional[SegmentResult]:
        self.text += "a"
        return SegmentResult(text=self.text, language="German")

    def finish(self) -> Optional[SegmentResult]:
        return SegmentResult(text=self.text + "!", language="German")


class StreamBackend(SttBackend):
    """Attrappe im Stil von Qwen3-ASR/vLLM mit nativem Streaming."""

    name = "stream-fake"
    model_name = "Qwen/Qwen3-ASR-1.7B"

    def __init__(self) -> None:
        self.sessions = 0
        self.transcribe_calls = 0

    @property
    def supports_stream(self) -> bool:
        return True

    def open_stream(self, language: Optional[str]) -> StreamSession:
        self.sessions += 1
        return FakeStreamSession()

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        self.transcribe_calls += 1
        return SegmentResult(text="fallback", language=language)


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class ServerHarness:
    def __init__(self, backend: SttBackend) -> None:
        import uvicorn

        stt_server.STATE.backend = backend
        stt_server.STATE.default_language = None
        stt_server.STATE.segmenter_config.update({"silence_ms": 400, "partial_every_ms": 300, "vad_mode": 2})
        self.port = free_port()
        config = uvicorn.Config(
            stt_server.app, host="127.0.0.1", port=self.port, log_level="warning", ws="auto"
        )
        self.server = uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    def __enter__(self) -> "ServerHarness":
        self.thread.start()
        deadline = time.time() + 20
        while not self.server.started and time.time() < deadline:
            time.sleep(0.05)
        if not self.server.started:
            raise RuntimeError("Testserver startet nicht")
        return self

    def __exit__(self, *exc) -> None:
        self.server.should_exit = True
        self.thread.join(timeout=10)
        stt_server.STATE.backend = None

    @property
    def ws_url(self) -> str:
        return f"ws://127.0.0.1:{self.port}/stream"

    def health(self) -> dict:
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/health", timeout=5) as response:
            return json.loads(response.read().decode("utf-8"))


async def speak(ws, silence_before: float, speech: float, silence_after: float) -> List[dict]:
    events: List[dict] = []
    blocks = [tone(silence_before, 0.0), tone(speech, 0.3), tone(silence_after, 0.0)]
    for block in blocks:
        for offset in range(0, block.size, 320):
            await ws.send(block[offset : offset + 320].tobytes())
            await asyncio.sleep(0.003)

    deadline = time.time() + 8
    while time.time() < deadline:
        try:
            message = json.loads(await asyncio.wait_for(ws.recv(), timeout=1.5))
        except asyncio.TimeoutError:
            break
        events.append(message)
        if message.get("type") == "final":
            break
    return events


class SegmentPipelineTest(unittest.TestCase):
    def test_ready_health_and_segment_messages(self) -> None:
        import websockets

        backend = SegmentBackend()
        with ServerHarness(backend) as harness:
            health = harness.health()
            self.assertTrue(health["ok"])
            self.assertEqual(health["backend"], "segment-fake")
            self.assertEqual(health["model"], "test-model")
            self.assertFalse(health["streaming"])
            self.assertIn("qwen3-asr", health["backends"])

            async def run() -> None:
                async with websockets.connect(harness.ws_url) as ws:
                    ready = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                    self.assertEqual(ready["type"], "ready")
                    self.assertEqual(ready["backend"], "segment-fake")
                    self.assertEqual(ready["sampleRate"], 16000)

                    events = await speak(ws, 0.3, 1.2, 0.8)
                    kinds = [event["type"] for event in events]
                    self.assertIn("partial", kinds)
                    self.assertIn("final", kinds)
                    final = [event for event in events if event["type"] == "final"][-1]
                    self.assertEqual(final["text"], "final text")
                    self.assertEqual(final["lang"], "auto")

            asyncio.run(run())

        self.assertTrue(backend.calls)
        self.assertTrue(any(call[2] for call in backend.calls), "mindestens ein finaler Aufruf")

    def test_partials_can_be_disabled(self) -> None:
        import websockets

        backend = SegmentBackend(partials=False)
        with ServerHarness(backend) as harness:

            async def run() -> None:
                async with websockets.connect(harness.ws_url) as ws:
                    await asyncio.wait_for(ws.recv(), timeout=5)
                    events = await speak(ws, 0.3, 1.2, 0.8)
                    kinds = [event["type"] for event in events]
                    self.assertNotIn("partial", kinds)
                    self.assertIn("final", kinds)

            asyncio.run(run())


class SpeakerBackend(SegmentBackend):
    """Attrappe, die Sprecher-Tags wie Nemotron liefert."""

    name = "speaker-fake"

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        self.calls.append((pcm.size, language, final))
        text = "<spk:1> final text" if final else "<spk:1> partial text"
        return SegmentResult(text=text, language=language or "auto")


class SpeakerPipelineTest(unittest.TestCase):
    def test_speaker_tag_is_split_into_field(self) -> None:
        import websockets

        backend = SpeakerBackend()
        with ServerHarness(backend) as harness:
            self.assertIn("speakerTags", harness.health())

            async def run() -> None:
                async with websockets.connect(harness.ws_url) as ws:
                    await asyncio.wait_for(ws.recv(), timeout=5)
                    events = await speak(ws, 0.3, 1.2, 0.8)
                    final = [event for event in events if event["type"] == "final"][-1]
                    self.assertEqual(final["speaker"], 2, "<spk:1> ist 0-basiert -> Sprecher 2")
                    self.assertEqual(final["text"], "final text", "Tag verschwindet aus dem Untertitel")

                    partials = [event for event in events if event["type"] == "partial"]
                    self.assertTrue(partials, "Zwischenergebnisse vorhanden")
                    self.assertEqual(partials[0]["speaker"], 2)

            asyncio.run(run())

class StreamingPipelineTest(unittest.TestCase):
    def test_stream_session_supplies_partials_and_final(self) -> None:
        import websockets

        backend = StreamBackend()
        with ServerHarness(backend) as harness:
            self.assertTrue(harness.health()["streaming"])

            async def run() -> None:
                async with websockets.connect(harness.ws_url) as ws:
                    ready = json.loads(await asyncio.wait_for(ws.recv(), timeout=5))
                    self.assertTrue(ready["streaming"])
                    self.assertEqual(ready["model"], "Qwen/Qwen3-ASR-1.7B")

                    await ws.send(json.dumps({"type": "config", "language": "de", "sampleRate": 16000}))
                    events = await speak(ws, 0.3, 1.2, 0.8)

                    partials = [event for event in events if event["type"] == "partial"]
                    finals = [event for event in events if event["type"] == "final"]
                    self.assertTrue(partials, "Streaming liefert Zwischenergebnisse")
                    self.assertTrue(partials[0]["text"].startswith("a"))
                    self.assertTrue(finals, "Streaming liefert ein Endergebnis")
                    self.assertTrue(finals[-1]["text"].endswith("!"))
                    self.assertEqual(finals[-1]["lang"], "German")

            asyncio.run(run())

        self.assertGreaterEqual(backend.sessions, 2, "nach dem Endergebnis wird eine neue Session geöffnet")
        self.assertEqual(backend.transcribe_calls, 0, "Streaming umgeht den Segment-Pfad")


def http_json(url: str, method: str = "GET", body: bytes = b"") -> dict:
    """Kleiner HTTP-Helfer: JSON rein, JSON raus (HTTP-Fehler als dict mit status)."""
    request = urllib.request.Request(url, data=body or None, method=method)
    if body:
        request.add_header("Content-Type", "application/octet-stream")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        payload = exc.read().decode("utf-8") or "{}"
        return {"status": exc.code, **json.loads(payload)}


class HttpTransportTest(unittest.TestCase):
    """Der Pfad, den die Erweiterung nutzt: Audio per POST, Ereignisse per Long-Poll."""

    def test_session_audio_and_events(self) -> None:
        backend = SegmentBackend()
        with ServerHarness(backend) as harness:
            base = f"http://127.0.0.1:{harness.port}"
            self.assertEqual(harness.health()["transport"], "http")

            created = http_json(base + "/session", method="POST")
            self.assertEqual(created["type"], "ready")
            self.assertEqual(created["sampleRate"], 16000)
            self.assertEqual(created["backend"], "segment-fake")
            session_id = created["id"]

            events: List[dict] = []
            since = 0

            async def run() -> None:
                nonlocal since
                for block in (tone(0.3, 0.0), tone(1.2, 0.3), tone(0.8, 0.0)):
                    for offset in range(0, block.size, 320):
                        chunk = block[offset : offset + 320].tobytes()
                        await asyncio.to_thread(
                            http_json, f"{base}/session/{session_id}/audio", "POST", chunk
                        )
                        await asyncio.sleep(0.003)

                deadline = time.time() + 10
                while time.time() < deadline:
                    payload = await asyncio.to_thread(
                        http_json, f"{base}/session/{session_id}/events?since={since}&wait=2"
                    )
                    if "events" not in payload:
                        self.fail(f"Poll-Fehler: {payload}")
                    since = payload["next"]
                    events.extend(payload["events"])
                    if any(event["type"] == "final" for event in events):
                        return

            asyncio.run(run())

            kinds = [event["type"] for event in events]
            self.assertIn("partial", kinds)
            self.assertIn("final", kinds)
            final = [event for event in events if event["type"] == "final"][-1]
            self.assertEqual(final["text"], "final text")

            closed = http_json(f"{base}/session/{session_id}", method="DELETE")
            self.assertTrue(closed.get("ok"))
            self.assertEqual(http_json(f"{base}/session/{session_id}/events")["status"], 404)

    def test_unknown_session_is_404(self) -> None:
        with ServerHarness(SegmentBackend()) as harness:
            base = f"http://127.0.0.1:{harness.port}"
            self.assertEqual(http_json(base + "/session/nope/audio", "POST", b"\x00\x00")["status"], 404)
            self.assertEqual(http_json(base + "/session/nope/events")["status"], 404)

    def test_config_sets_language(self) -> None:
        with ServerHarness(SegmentBackend()) as harness:
            base = f"http://127.0.0.1:{harness.port}"
            session_id = http_json(base + "/session", method="POST")["id"]
            payload = b'{"language":"ja"}'
            request = urllib.request.Request(
                f"{base}/session/{session_id}/config", data=payload, method="POST"
            )
            request.add_header("Content-Type", "application/json")
            with urllib.request.urlopen(request, timeout=10) as response:
                result = json.loads(response.read().decode("utf-8"))
            self.assertEqual(result["language"], "ja")
            http_json(f"{base}/session/{session_id}", method="DELETE")


if __name__ == "__main__":
    unittest.main()
