#!/usr/bin/env python3
"""
Lokaler Streaming-Speech-to-Text-Server für den Firefox-Live-Chat-Übersetzer.

Empfängt 16-kHz-mono-PCM (s16le), erkennt Sprachsegmente per VAD und liefert
Zwischen- sowie Endergebnisse als JSON zurück. Es findet keine Übersetzung statt –
das übernimmt das lokale LLM in der Extension.

Transport: HTTP (Standard, den die Erweiterung nutzt) — ``POST /session``,
``POST /session/{id}/audio``, ``GET /session/{id}/events``. Firefox stuft
``ws://``-Verbindungen aus Erweiterungen heraus grundsätzlich auf ``wss://`` hoch
(TLS), deshalb ist der WebSocket-Pfad ``/stream`` nur noch für Testclients da,
die selbst TLS/WS sprechen.

Backends (``--backend``):

    whisper    faster-whisper (Standard, CPU/GPU, sehr breite Sprachabdeckung)
    qwen3-asr  Qwen3-ASR-0.6B/1.7B (transformers oder vLLM, natives Streaming mit vLLM)
    nemotron   Nemotron 3.5 Transcribe über NeMo-Speech.cpp / vLLM / NIM (HTTP)

Beispiele:

    python stt_server.py --model large-v3-turbo --device auto
    python stt_server.py --backend qwen3-asr --qwen-model Qwen/Qwen3-ASR-1.7B --qwen-engine vllm --qwen-stream
    python stt_server.py --backend nemotron --nemotron-url http://127.0.0.1:8080 --nemotron-model salm

Standardmäßig lauscht der Server auf http://127.0.0.1:8765.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Deque, Dict, List, Optional, Tuple

import numpy as np
import uvicorn
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backends import (
    BACKEND_NAMES,
    SAMPLE_RATE,
    SttBackend,
    SttBackendError,
    StreamSession,
    create_backend,
    normalize_language,
)
from speaker_tags import split_speaker

LOG = logging.getLogger("ytlt.stt")

FRAME_MS = 20
FRAME_SAMPLES = SAMPLE_RATE * FRAME_MS // 1000  # 320

# Bekannte Whisper-Halluzinationen bei Stille/Musik.
HALLUCINATION_MARKERS = (
    "amara.org",
    "untertitel der",
    "untertitel von",
    "subtitles by",
    "thanks for watching",
    "vielen dank fürs zuschauen",
    "vielen dank für das zuschauen",
    "please subscribe",
)


def is_hallucination(text: str) -> bool:
    clean = text.strip().lower().strip(" .!?…♪")
    if len(clean) < 2:
        return True
    return any(marker in clean for marker in HALLUCINATION_MARKERS)


# --------------------------------------------------------------------------- #
# VAD
# --------------------------------------------------------------------------- #


class Vad:
    """WebRTC-VAD mit RMS-Fallback, falls das Paket fehlt."""

    def __init__(self, mode: int = 2, energy_threshold: float = 0.008) -> None:
        self._webrtc = None
        try:
            import webrtcvad  # type: ignore

            self._webrtc = webrtcvad.Vad(mode)
            LOG.info("VAD: WebRTC (Modus %s)", mode)
        except Exception as exc:  # pragma: no cover - optionale Abhängigkeit
            LOG.warning("VAD: webrtcvad nicht verfügbar (%s) – nutze Energie-VAD", exc)
        self.energy_threshold = energy_threshold

    def is_speech(self, frame: np.ndarray) -> bool:
        if self._webrtc is not None:
            try:
                return bool(self._webrtc.is_speech(frame.tobytes(), SAMPLE_RATE))
            except Exception:
                pass
        samples = frame.astype(np.float32) / 32768.0
        rms = float(np.sqrt(np.mean(samples * samples))) if samples.size else 0.0
        return rms >= self.energy_threshold


# --------------------------------------------------------------------------- #
# Segmentierung
# --------------------------------------------------------------------------- #


@dataclass
class Segmenter:
    vad: Vad
    silence_ms: int = 500
    min_speech_ms: int = 320
    max_segment_ms: int = 12000
    partial_every_ms: int = 700

    _buffer: np.ndarray = field(default_factory=lambda: np.zeros(0, dtype=np.int16))
    _frames: List[np.ndarray] = field(default_factory=list)
    _speech_frames: int = 0
    _silence_run: int = 0
    _started: bool = False
    _since_partial_ms: int = 0
    _utterance_ms: int = 0

    @property
    def _silence_frames_needed(self) -> int:
        return max(1, self.silence_ms // FRAME_MS)

    @property
    def _min_speech_frames(self) -> int:
        return max(1, self.min_speech_ms // FRAME_MS)

    def _reset(self) -> None:
        self._frames = []
        self._speech_frames = 0
        self._silence_run = 0
        self._started = False
        self._since_partial_ms = 0
        self._utterance_ms = 0

    def _audio(self) -> np.ndarray:
        if not self._frames:
            return np.zeros(0, dtype=np.int16)
        return np.concatenate(self._frames)

    def feed(self, pcm: np.ndarray) -> List[Tuple[str, np.ndarray]]:
        events: List[Tuple[str, np.ndarray]] = []
        if self._buffer.size:
            self._buffer = np.concatenate((self._buffer, pcm))
        else:
            self._buffer = pcm

        while self._buffer.size >= FRAME_SAMPLES:
            frame = self._buffer[:FRAME_SAMPLES]
            self._buffer = self._buffer[FRAME_SAMPLES:]

            speech = self.vad.is_speech(frame)

            if speech:
                self._speech_frames += 1
                self._silence_run = 0
                if not self._started and self._speech_frames >= 2:
                    self._started = True
                if self._started:
                    self._frames.append(frame)
                    self._utterance_ms += FRAME_MS
            else:
                if self._started:
                    self._frames.append(frame)
                    self._utterance_ms += FRAME_MS
                    self._silence_run += 1
                    if self._silence_run >= self._silence_frames_needed:
                        events.append(("final", self._audio()))
                        self._reset()
                        continue
                else:
                    self._speech_frames = 0

            if self._started:
                if self._utterance_ms >= self.max_segment_ms:
                    events.append(("final", self._audio()))
                    self._reset()
                    continue

                self._since_partial_ms += FRAME_MS
                if self._since_partial_ms >= self.partial_every_ms:
                    self._since_partial_ms = 0
                    events.append(("partial", self._audio()))

        return events

    def flush(self) -> Optional[np.ndarray]:
        if self._started and self._speech_frames >= self._min_speech_frames:
            audio = self._audio()
            self._reset()
            return audio
        self._reset()
        return None


# --------------------------------------------------------------------------- #
# Job-Queue mit Zusammenfassen veralteter Zwischenergebnisse
# --------------------------------------------------------------------------- #


class JobQueue:
    def __init__(self) -> None:
        self._event = asyncio.Event()
        self._partial: Optional[np.ndarray] = None
        self._finals: Deque[np.ndarray] = deque()

    def put_partial(self, audio: np.ndarray) -> None:
        self._partial = audio
        self._event.set()

    def put_final(self, audio: np.ndarray) -> None:
        self._finals.append(audio)
        self._event.set()

    @property
    def has_newer_partial(self) -> bool:
        return self._partial is not None or bool(self._finals)

    async def get(self) -> Tuple[str, np.ndarray]:
        while True:
            self._event.clear()
            if self._finals:
                return "final", self._finals.popleft()
            if self._partial is not None:
                audio = self._partial
                self._partial = None
                return "partial", audio
            await self._event.wait()


# --------------------------------------------------------------------------- #
# Serverzustand
# --------------------------------------------------------------------------- #


@dataclass
class ServerState:
    backend: Optional[SttBackend] = None
    default_language: Optional[str] = None
    segmenter_config: dict = field(
        default_factory=lambda: {"silence_ms": 500, "partial_every_ms": 700, "vad_mode": 2}
    )
    started_at: float = field(default_factory=time.time)


STATE = ServerState()


# --------------------------------------------------------------------------- #
# FastAPI-App
# --------------------------------------------------------------------------- #

app = FastAPI(title="YTLT Local STT", version="1.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

Emit = Callable[[dict], Awaitable[None]]


async def _send(ws: WebSocket, payload: dict) -> None:
    try:
        await ws.send_text(json.dumps(payload, ensure_ascii=False))
    except Exception:  # pragma: no cover - Verbindung bereits weg
        pass


class StreamPipeline:
    """Ein Client: VAD -> Segmente -> Backend -> Ereignisse, transportunabhaengig."""

    def __init__(self, backend: SttBackend, emit: Emit) -> None:
        self.backend = backend
        self.emit = emit
        self.language: Optional[str] = STATE.default_language
        self.closed = False
        self.segmenter = Segmenter(
            vad=Vad(mode=int(STATE.segmenter_config["vad_mode"])),
            silence_ms=int(STATE.segmenter_config["silence_ms"]),
            partial_every_ms=int(STATE.segmenter_config["partial_every_ms"]),
        )
        self.jobs = JobQueue()
        self._stream: Optional[StreamSession] = None
        self._worker: Optional[asyncio.Task] = None

    async def start(self) -> None:
        self._worker = asyncio.create_task(self._transcribe_loop())

    def _open_stream(self) -> Optional[StreamSession]:
        if not self.backend.supports_stream:
            return None
        try:
            return self.backend.open_stream(self.language)
        except SttBackendError as exc:
            LOG.warning("Streaming-Kanal nicht verfügbar: %s", exc)
            return None

    async def _finish_stream(self) -> None:
        session = self._stream
        self._stream = None
        if session is None:
            return
        try:
            final = await asyncio.to_thread(session.finish)
        except Exception as exc:  # pragma: no cover
            LOG.warning("Streaming-Abschluss fehlgeschlagen: %s", exc)
            return
        if not final or final.is_empty():
            return
        speaker, spoken = split_speaker(final.text)
        if not spoken or is_hallucination(spoken):
            return
        payload = {
            "type": "final",
            "text": spoken,
            "lang": final.language or self.language,
            "duration": final.duration,
        }
        if speaker is not None:
            payload["speaker"] = speaker
        await self.emit(payload)

    async def _transcribe_loop(self) -> None:
        while not self.closed:
            kind, audio = await self.jobs.get()
            if self.closed:
                return
            if kind == "partial" and self.jobs.has_newer_partial:
                continue
            try:
                result = await asyncio.to_thread(
                    self.backend.transcribe, audio, self.language, kind == "final"
                )
            except Exception as exc:  # pragma: no cover
                LOG.exception("Transkription fehlgeschlagen")
                await self.emit({"type": "error", "message": str(exc)})
                continue
            if result.is_empty():
                continue
            speaker, spoken = split_speaker(result.text)
            if not spoken or is_hallucination(spoken):
                continue
            payload = {
                "type": kind,
                "text": spoken,
                "lang": result.language or self.language,
                "duration": result.duration
                if result.duration is not None
                else round(audio.size / SAMPLE_RATE, 2),
            }
            if speaker is not None:
                payload["speaker"] = speaker
            await self.emit(payload)

    async def feed(self, chunk: bytes) -> None:
        pcm = np.frombuffer(chunk, dtype=np.int16)
        if not pcm.size:
            return
        events = self.segmenter.feed(pcm)

        if not self.backend.supports_stream:
            for kind, audio in events:
                if kind == "final":
                    self.jobs.put_final(audio)
                elif self.backend.partials:
                    self.jobs.put_partial(audio)
            return

        if self._stream is None:
            self._stream = self._open_stream()
        if self._stream is not None:
            try:
                partial = await asyncio.to_thread(self._stream.feed, pcm)
            except Exception as exc:  # pragma: no cover
                LOG.warning("Streaming-Fehler: %s", exc)
                partial = None
            if partial and not partial.is_empty():
                speaker, spoken = split_speaker(partial.text)
                if spoken and not is_hallucination(spoken):
                    payload = {
                        "type": "partial",
                        "text": spoken,
                        "lang": partial.language or self.language,
                    }
                    if speaker is not None:
                        payload["speaker"] = speaker
                    await self.emit(payload)

        if any(kind == "final" for kind, _audio in events):
            await self._finish_stream()
            self._stream = self._open_stream()

    async def set_language(self, language: Optional[str]) -> None:
        if language == self.language:
            return
        if self._stream is not None:
            await self._finish_stream()
        self.language = language
        LOG.info("Sprache gesetzt: %s", language or "auto")

    async def flush(self) -> None:
        if self._stream is not None:
            await self._finish_stream()
            self._stream = self._open_stream()
            return
        audio = self.segmenter.flush()
        if audio is not None:
            self.jobs.put_final(audio)

    async def close(self) -> None:
        self.closed = True
        worker = self._worker
        if worker is None:
            return
        worker.cancel()
        try:
            await worker
        except (asyncio.CancelledError, Exception):
            pass


def _ready_payload(backend: SttBackend) -> dict:
    return {"type": "ready", **backend.describe(), "sampleRate": SAMPLE_RATE}


@app.get("/health")
async def health() -> JSONResponse:
    backend = STATE.backend
    info = {
        "ok": backend is not None,
        "sampleRate": SAMPLE_RATE,
        "defaultLanguage": STATE.default_language,
        "backends": list(BACKEND_NAMES),
        "transport": "http",
        "uptimeSec": round(time.time() - STATE.started_at, 1),
    }
    if backend is not None:
        info.update(backend.describe())
    return JSONResponse(info)


# --------------------------------------------------------------------------- #
# HTTP-Transport (das nutzt die Erweiterung)
# --------------------------------------------------------------------------- #

HTTP_SESSION_TTL_S = 90.0
HTTP_EVENTS_MAX = 4000
HTTP_EVENTS_KEEP = 3000


@dataclass
class HttpSession:
    pipeline: Optional[StreamPipeline] = None
    events: List[dict] = field(default_factory=list)
    signal: asyncio.Event = field(default_factory=asyncio.Event)
    base: int = 0
    last_audio: float = field(default_factory=time.time)


HTTP_SESSIONS: Dict[str, HttpSession] = {}


def _push_event(state: HttpSession, payload: dict) -> None:
    state.events.append(payload)
    overflow = len(state.events) - HTTP_EVENTS_MAX
    if overflow > 0:
        del state.events[: max(overflow, len(state.events) - HTTP_EVENTS_KEEP)]
        state.base += overflow
    state.signal.set()


async def _drop_session(session_id: str) -> None:
    state = HTTP_SESSIONS.pop(session_id, None)
    if state is not None and state.pipeline is not None:
        await state.pipeline.close()


async def _sweep_sessions() -> None:
    now = time.time()
    for session_id, state in list(HTTP_SESSIONS.items()):
        if now - state.last_audio > HTTP_SESSION_TTL_S:
            LOG.info("HTTP-Session %s abgelaufen", session_id[:8])
            await _drop_session(session_id)


def _get_session(session_id: str) -> Optional[HttpSession]:
    state = HTTP_SESSIONS.get(session_id)
    if state is None or state.pipeline is None:
        return None
    return state


@app.post("/session")
async def create_session() -> JSONResponse:
    backend = STATE.backend
    if backend is None:  # pragma: no cover
        return JSONResponse({"error": "Modell nicht geladen"}, status_code=503)
    await _sweep_sessions()

    state = HttpSession()

    async def emit(payload: dict) -> None:
        _push_event(state, payload)

    state.pipeline = StreamPipeline(backend, emit)
    await state.pipeline.start()

    session_id = uuid.uuid4().hex
    HTTP_SESSIONS[session_id] = state
    LOG.info("HTTP-Session %s gestartet (Backend %s)", session_id[:8], backend.name)
    return JSONResponse({"id": session_id, **_ready_payload(backend)})


@app.post("/session/{session_id}/audio")
async def push_audio(session_id: str, request: Request) -> JSONResponse:
    state = _get_session(session_id)
    if state is None:
        return JSONResponse({"error": "Session unbekannt"}, status_code=404)
    body = await request.body()
    state.last_audio = time.time()
    if body:
        await state.pipeline.feed(body)
    return JSONResponse({"ok": True, "bytes": len(body)})


@app.post("/session/{session_id}/flush")
async def flush_session(session_id: str) -> JSONResponse:
    state = _get_session(session_id)
    if state is None:
        return JSONResponse({"error": "Session unbekannt"}, status_code=404)
    await state.pipeline.flush()
    return JSONResponse({"ok": True})


@app.post("/session/{session_id}/config")
async def configure_session(session_id: str, request: Request) -> JSONResponse:
    state = _get_session(session_id)
    if state is None:
        return JSONResponse({"error": "Session unbekannt"}, status_code=404)
    try:
        payload = await request.json()
    except Exception:
        payload = {}
    language = normalize_language(payload.get("language")) if isinstance(payload, dict) else None
    await state.pipeline.set_language(language)
    return JSONResponse({"ok": True, "language": state.pipeline.language})


@app.get("/session/{session_id}/events")
async def poll_events(session_id: str, since: int = 0, wait: float = 10.0) -> JSONResponse:
    state = _get_session(session_id)
    if state is None:
        return JSONResponse({"error": "Session unbekannt"}, status_code=404)

    loop = asyncio.get_running_loop()
    deadline = loop.time() + max(0.0, min(wait, 30.0))
    while state.base + len(state.events) <= since and not state.pipeline.closed:
        remaining = deadline - loop.time()
        if remaining <= 0:
            break
        state.signal.clear()
        try:
            await asyncio.wait_for(state.signal.wait(), timeout=remaining)
        except asyncio.TimeoutError:
            break

    await _sweep_sessions()
    start = max(0, since - state.base)
    return JSONResponse({"events": state.events[start:], "next": state.base + len(state.events)})


@app.delete("/session/{session_id}")
async def delete_session(session_id: str) -> JSONResponse:
    if HTTP_SESSIONS.get(session_id) is None:
        return JSONResponse({"error": "Session unbekannt"}, status_code=404)
    LOG.info("HTTP-Session %s beendet", session_id[:8])
    await _drop_session(session_id)
    return JSONResponse({"ok": True})


# --------------------------------------------------------------------------- #
# WebSocket-Transport (nur fuer Testclients: Firefox stuft ws:// auf wss:// hoch)
# --------------------------------------------------------------------------- #


@app.websocket("/stream")
async def stream(ws: WebSocket) -> None:
    await ws.accept()
    backend = STATE.backend
    if backend is None:  # pragma: no cover
        await _send(ws, {"type": "error", "message": "Modell nicht geladen"})
        await ws.close(code=1011)
        return

    async def emit(payload: dict) -> None:
        await _send(ws, payload)

    pipeline = StreamPipeline(backend, emit)
    await pipeline.start()
    await emit(_ready_payload(backend))
    LOG.info("Client verbunden (Backend %s)", backend.name)

    try:
        while True:
            message = await ws.receive()
            if message.get("type") == "websocket.disconnect":
                break

            chunk = message.get("bytes")
            if chunk:
                await pipeline.feed(chunk)
                continue

            raw = message.get("text")
            if not raw:
                continue
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(data, dict):
                continue

            kind = data.get("type")
            if kind == "config":
                await pipeline.set_language(normalize_language(data.get("language")))
            elif kind == "flush":
                await pipeline.flush()
            elif kind == "ping":
                await emit({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception:  # pragma: no cover
        LOG.exception("Verbindungsfehler")
    finally:
        await pipeline.close()
        LOG.info("Client getrennt")


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Lokaler Streaming-STT-Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind-Adresse (Standard: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Port (Standard: 8765)")
    parser.add_argument(
        "--backend",
        default="whisper",
        choices=BACKEND_NAMES,
        help="STT-Backend (Standard: whisper)",
    )
    parser.add_argument("--language", default="", help="Erzwingt eine Sprache (z. B. de); leer = automatisch")
    parser.add_argument("--silence-ms", type=int, default=500, help="Stille bis Segmentende")
    parser.add_argument("--partial-ms", type=int, default=700, help="Abstand der Zwischenergebnisse")
    parser.add_argument("--vad-mode", type=int, default=2, choices=[0, 1, 2, 3], help="WebRTC-VAD-Aggressivität")
    parser.add_argument("--log-level", default="info", choices=["debug", "info", "warning", "error"])

    whisper = parser.add_argument_group("faster-whisper")
    whisper.add_argument("--model", default="large-v3-turbo", help="faster-whisper-Modell")
    whisper.add_argument("--device", default="auto", help="auto | cuda | cpu")
    whisper.add_argument("--compute-type", default="default", help="default | int8 | int8_float16 | float16")
    whisper.add_argument("--cpu-threads", type=int, default=0, help="CPU-Threads (0 = automatisch)")
    whisper.add_argument("--beam-size", type=int, default=2, help="Beam-Size für finale Segmente")
    whisper.add_argument("--initial-prompt", default="", help="Kontext/Glossar für Whisper")

    qwen = parser.add_argument_group("Qwen3-ASR")
    qwen.add_argument("--qwen-model", default="Qwen/Qwen3-ASR-1.7B", help="HF-Repo oder lokaler Pfad")
    qwen.add_argument("--qwen-engine", default="transformers", choices=["transformers", "vllm"])
    qwen.add_argument("--qwen-device-map", default="cuda:0", help="transformers: device_map (z. B. cuda:0, cpu)")
    qwen.add_argument("--qwen-dtype", default="bfloat16", choices=["bfloat16", "float16", "float32"])
    qwen.add_argument("--qwen-attn", default="", help="z. B. flash_attention_2 (transformers)")
    qwen.add_argument("--qwen-max-new-tokens", type=int, default=256, help="Token-Budget pro Segment")
    qwen.add_argument("--qwen-gpu-memory-utilization", type=float, default=0.8, help="vLLM: GPU-Auslastung")
    qwen.add_argument("--qwen-stream", action="store_true", help="natives Streaming (nur mit --qwen-engine vllm)")
    qwen.add_argument("--qwen-stream-chunk-sec", type=float, default=2.0, help="Streaming-Chunkgröße in Sekunden")
    qwen.add_argument("--qwen-unfixed-chunks", type=int, default=2, help="Streaming: bewegliche Chunks")
    qwen.add_argument("--qwen-unfixed-tokens", type=int, default=5, help="Streaming: bewegliche Tokens")

    nemo = parser.add_argument_group("Nemotron 3.5 Transcribe")
    nemo.add_argument("--nemotron-url", default="http://127.0.0.1:8080", help="NeMo-Speech.cpp / vLLM / NIM")
    nemo.add_argument("--nemotron-model", default="salm", help="Modell-ID des Servers (NeMo-Speech.cpp: salm)")
    nemo.add_argument(
        "--nemotron-mode",
        default="chat",
        choices=["chat", "transcriptions"],
        help="chat = /v1/chat/completions (Instruktionen), transcriptions = multipart-Upload",
    )
    nemo.add_argument("--nemotron-instruction", default="", help="Transkriptionsstil / Kontextbegriffe")
    nemo.add_argument("--nemotron-api-key", default="", help="Bearer-Token, falls der Server Auth verlangt")
    nemo.add_argument("--nemotron-timeout", type=float, default=120.0, help="HTTP-Zeitlimit in Sekunden")
    nemo.add_argument(
        "--nemotron-partials",
        action="store_true",
        help="Zwischenergebnisse anfordern (teuer: 30B-Modell pro Teilsegment)",
    )
    nemo.add_argument(
        "--nemotron-speakers",
        action="store_true",
        help="Sprecher-Tags (<spk:0>) anfordern und als 'speaker' mitliefern",
    )

    return parser.parse_args()


def main() -> None:
    args = parse_args()

    logging.basicConfig(
        level=getattr(logging, args.log_level.upper()),
        format="%(asctime)s %(levelname)s %(message)s",
    )

    STATE.segmenter_config["silence_ms"] = args.silence_ms
    STATE.segmenter_config["partial_every_ms"] = args.partial_ms
    STATE.segmenter_config["vad_mode"] = args.vad_mode
    STATE.default_language = normalize_language(args.language)
    STATE.started_at = time.time()

    try:
        STATE.backend = create_backend(args.backend, args)
    except (SttBackendError, ValueError) as exc:
        LOG.error("%s", exc)
        raise SystemExit(1) from None

    status = STATE.backend.probe()
    if status:
        LOG.info("%s", status)

    LOG.info(
        "STT-Server läuft auf http://%s:%s (Backend: %s, Modell: %s, Streaming: %s)",
        args.host,
        args.port,
        STATE.backend.name,
        STATE.backend.model_name,
        STATE.backend.supports_stream,
    )
    uvicorn.run(app, host=args.host, port=args.port, log_level=args.log_level, ws="auto")


if __name__ == "__main__":
    main()
