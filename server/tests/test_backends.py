"""Tests für die STT-Backends (ohne echte Modellgewichte).

Aufruf:  python -m unittest discover -s server/tests
"""

from __future__ import annotations

import argparse
import base64
import json
import pathlib
import sys
import threading
import types
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np

SERVER_DIR = pathlib.Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from backends import BACKEND_NAMES, create_backend, normalize_language  # noqa: E402
from backends.base import SttBackend, SttBackendError  # noqa: E402
from backends.nemotron_backend import NemotronBackend, DEFAULT_INSTRUCTION, wav_bytes  # noqa: E402
from backends.qwen3_asr_backend import Qwen3AsrBackend, qwen_language_name  # noqa: E402


def tone(duration_s: float = 0.6, amplitude: float = 0.3) -> np.ndarray:
    total = int(16000 * duration_s)
    t = np.arange(total) / 16000.0
    return (np.sin(2 * np.pi * 220 * t) * amplitude * 32767).astype(np.int16)


# --------------------------------------------------------------------------- #
# Gemeinsame Helfer
# --------------------------------------------------------------------------- #


class RecordingHandler(BaseHTTPRequestHandler):
    routes: dict = {}
    requests: list = []

    def _handle(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        type(self).requests.append(
            {
                "method": self.command,
                "path": self.path,
                "content_type": self.headers.get("Content-Type", ""),
                "authorization": self.headers.get("Authorization"),
                "body": body,
            }
        )
        payload = type(self).routes.get(self.path)
        if payload is None:
            self.send_response(404)
            self.end_headers()
            return
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    do_GET = _handle
    do_POST = _handle

    def log_message(self, *args):  # noqa: D102 - Tests sollen still bleiben
        pass


class ServerFixture:
    def __init__(self, routes: dict) -> None:
        handler = type("Handler", (RecordingHandler,), {"routes": routes, "requests": []})
        self.handler = handler
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server.server_address[1]}"

    @property
    def requests(self) -> list:
        return self.handler.requests

    def __enter__(self) -> "ServerFixture":
        self.thread.start()
        return self

    def __exit__(self, *exc) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)


# --------------------------------------------------------------------------- #
# Basis-Helfer
# --------------------------------------------------------------------------- #


class LanguageHelperTest(unittest.TestCase):
    def test_normalize_language(self) -> None:
        self.assertIsNone(normalize_language(""))
        self.assertIsNone(normalize_language("auto"))
        self.assertIsNone(normalize_language(None))
        self.assertEqual(normalize_language(" de "), "de")
        self.assertEqual(normalize_language("zh_CN"), "zh-CN")

    def test_qwen_language_names(self) -> None:
        self.assertEqual(qwen_language_name("de"), "German")
        self.assertEqual(qwen_language_name("ja-JP"), "Japanese")
        self.assertEqual(qwen_language_name("zh-TW"), "Chinese")
        self.assertIsNone(qwen_language_name("auto"))
        self.assertIsNone(qwen_language_name("xx-unknown"))

    def test_wav_bytes_is_valid_wave(self) -> None:
        import io
        import wave

        data = wav_bytes(tone(0.2))
        with wave.open(io.BytesIO(data), "rb") as handle:
            self.assertEqual(handle.getnchannels(), 1)
            self.assertEqual(handle.getsampwidth(), 2)
            self.assertEqual(handle.getframerate(), 16000)
            self.assertAlmostEqual(handle.getnframes(), 0.2 * 16000, delta=2)


# --------------------------------------------------------------------------- #
# Nemotron 3.5 Transcribe
# --------------------------------------------------------------------------- #


class NemotronBackendTest(unittest.TestCase):
    def test_chat_mode_builds_instruction_and_audio(self) -> None:
        routes = {"/v1/chat/completions": {"choices": [{"message": {"content": " Hallo Welt "}}]}}
        with ServerFixture(routes) as fixture:
            backend = NemotronBackend(base_url=fixture.url, model="salm", mode="chat", timeout=10)
            result = backend.transcribe(tone(), "de", True)

            self.assertEqual(result.text, "Hallo Welt")
            self.assertEqual(result.language, "de")
            self.assertGreater(result.duration, 0.5)

            self.assertEqual(len(fixture.requests), 1)
            request = fixture.requests[0]
            self.assertEqual(request["path"], "/v1/chat/completions")
            body = json.loads(request["body"].decode("utf-8"))
            self.assertEqual(body["model"], "salm")
            self.assertEqual(body["language"], "de")
            content = body["messages"][0]["content"]
            self.assertEqual(content[0]["text"], DEFAULT_INSTRUCTION)
            audio = content[1]["input_audio"]
            self.assertEqual(audio["format"], "wav")
            decoded = base64.b64decode(audio["data"])
            self.assertTrue(decoded.startswith(b"RIFF"))

    def test_chat_mode_custom_instruction_and_api_key(self) -> None:
        routes = {"/v1/chat/completions": {"choices": [{"message": {"content": "ok"}}]}}
        with ServerFixture(routes) as fixture:
            backend = NemotronBackend(
                base_url=fixture.url,
                mode="chat",
                instruction="Transcribe with punctuation and capitalization. Context terms: CUDA, NVLink.",
                api_key="secret",
                timeout=10,
            )
            backend.transcribe(tone(0.3), None, True)

            request = fixture.requests[0]
            self.assertEqual(request["authorization"], "Bearer secret")
            body = json.loads(request["body"].decode("utf-8"))
            self.assertNotIn("language", body)
            self.assertIn("CUDA", body["messages"][0]["content"][0]["text"])

    def test_transcriptions_mode_uses_multipart(self) -> None:
        routes = {"/v1/audio/transcriptions": {"text": "Guten Tag"}}
        with ServerFixture(routes) as fixture:
            backend = NemotronBackend(base_url=fixture.url, model="nemotron-3.5", mode="transcriptions", timeout=10)
            result = backend.transcribe(tone(0.3), "de", True)

            self.assertEqual(result.text, "Guten Tag")
            request = fixture.requests[0]
            self.assertEqual(request["path"], "/v1/audio/transcriptions")
            self.assertIn("multipart/form-data; boundary=", request["content_type"])
            self.assertIn(b'name="file"; filename="segment.wav"', request["body"])
            self.assertIn(b'name="language"\r\n\r\nde', request["body"])
            self.assertIn(b'name="model"\r\n\r\nnemotron-3.5', request["body"])
            self.assertIn(b"RIFF", request["body"])

    def test_short_segments_are_skipped(self) -> None:
        backend = NemotronBackend(base_url="http://127.0.0.1:1", timeout=5)
        result = backend.transcribe(np.zeros(100, dtype=np.int16), "de", True)
        self.assertEqual(result.text, "")

    def test_unreachable_server_raises_helpful_error(self) -> None:
        backend = NemotronBackend(base_url="http://127.0.0.1:1", timeout=2)
        with self.assertRaises(SttBackendError) as ctx:
            backend.transcribe(tone(0.2), "de", True)
        self.assertIn("nicht erreichbar", str(ctx.exception))
        self.assertIn("nemo-speech serve", str(ctx.exception))

    def test_probe_reports_models(self) -> None:
        routes = {"/v1/models": {"data": [{"id": "salm"}, {"id": "nemotron-3.5"}]}}
        with ServerFixture(routes) as fixture:
            status = NemotronBackend(base_url=fixture.url).probe()
        self.assertIsNotNone(status)
        self.assertIn("salm", status)

    def test_partials_disabled_by_default(self) -> None:
        backend = NemotronBackend(base_url="http://127.0.0.1:1")
        self.assertFalse(backend.partials)
        self.assertFalse(backend.supports_stream)
        self.assertEqual(backend.describe()["backend"], "nemotron")


# --------------------------------------------------------------------------- #
# Qwen3-ASR
# --------------------------------------------------------------------------- #


class _FakeState:
    def __init__(self) -> None:
        self.text = ""
        self.language = None


class _FakeResult:
    def __init__(self, text: str, language: str) -> None:
        self.text = text
        self.language = language


class _FakeModel:
    def __init__(self, kind: str, **kwargs) -> None:
        self.kind = kind
        self.kwargs = kwargs
        self.calls = []
        self.stream_calls = 0

    def transcribe(self, audio, language=None):
        array, rate = audio if isinstance(audio, tuple) else (audio[0], audio[1])
        self.calls.append({"dtype": np.asarray(array).dtype, "rate": rate, "language": language})
        return [_FakeResult("  Hallo Welt  ", language or "English")]

    def init_streaming_state(self, **kwargs):
        self.kwargs.setdefault("stream_kwargs", kwargs)
        return _FakeState()

    def streaming_transcribe(self, array, state):
        self.stream_calls += 1
        state.text = "hallo"
        state.language = "German"

    def finish_streaming_transcribe(self, state):
        state.text = "hallo welt."


class _FakeQwenAsrModel:
    instances: list = []

    @classmethod
    def from_pretrained(cls, model, **kwargs):
        instance = _FakeModel("transformers", model=model, **kwargs)
        cls.instances.append(instance)
        return instance

    @classmethod
    def LLM(cls, **kwargs):
        instance = _FakeModel("vllm", **kwargs)
        cls.instances.append(instance)
        return instance


def _install_fake_qwen_module() -> types.SimpleNamespace:
    module = types.SimpleNamespace(Qwen3ASRModel=_FakeQwenAsrModel)
    sys.modules["qwen_asr"] = module
    return module


class Qwen3AsrBackendTest(unittest.TestCase):
    def setUp(self) -> None:
        _FakeQwenAsrModel.instances = []
        self._saved = sys.modules.get("qwen_asr")
        _install_fake_qwen_module()

    def tearDown(self) -> None:
        if self._saved is None:
            sys.modules.pop("qwen_asr", None)
        else:
            sys.modules["qwen_asr"] = self._saved

    def test_transformers_transcribe_maps_language_and_normalizes(self) -> None:
        backend = Qwen3AsrBackend(model="Qwen/Qwen3-ASR-1.7B", engine="transformers", device_map="cpu")
        result = backend.transcribe(tone(0.4), "de", True)

        self.assertEqual(result.text, "Hallo Welt")
        self.assertEqual(result.language, "German")
        self.assertEqual(backend.describe()["model"], "Qwen/Qwen3-ASR-1.7B")
        self.assertFalse(backend.supports_stream)

        model = _FakeQwenAsrModel.instances[-1]
        self.assertEqual(model.kind, "transformers")
        self.assertEqual(model.calls[0]["language"], "German")
        self.assertEqual(model.calls[0]["dtype"], np.float32)
        self.assertEqual(model.calls[0]["rate"], 16000)

    def test_auto_language_is_none(self) -> None:
        backend = Qwen3AsrBackend(engine="transformers", device_map="cpu")
        backend.transcribe(tone(0.2), "auto", True)
        self.assertIsNone(_FakeQwenAsrModel.instances[-1].calls[0]["language"])

    def test_vllm_streaming_session(self) -> None:
        backend = Qwen3AsrBackend(engine="vllm", stream=True, stream_chunk_sec=2.0)
        self.assertTrue(backend.supports_stream)

        model = _FakeQwenAsrModel.instances[-1]
        self.assertEqual(model.kind, "vllm")
        self.assertEqual(model.kwargs["model"], "Qwen/Qwen3-ASR-1.7B")
        self.assertEqual(model.kwargs["max_new_tokens"], 32)

        session = backend.open_stream("de")
        first = session.feed(tone(0.2))
        self.assertIsNotNone(first)
        self.assertEqual(first.text, "hallo")
        self.assertIsNone(session.feed(tone(0.2)), "unveränderter Text wird nicht erneut gesendet")

        final = session.finish()
        self.assertEqual(final.text, "hallo welt.")
        self.assertEqual(final.language, "German")

    def test_stream_requires_vllm(self) -> None:
        backend = Qwen3AsrBackend(engine="transformers", device_map="cpu", stream=True)
        self.assertFalse(backend.supports_stream)
        with self.assertRaises(SttBackendError):
            backend.open_stream("de")

    def test_missing_package_raises(self) -> None:
        sys.modules.pop("qwen_asr", None)
        sys.modules["qwen_asr"] = None  # ImportError erzwingen
        try:
            with self.assertRaises(SttBackendError) as ctx:
                Qwen3AsrBackend(engine="transformers")
            self.assertIn("qwen-asr", str(ctx.exception))
        finally:
            _install_fake_qwen_module()

    def test_transcribe_short_segment_is_empty(self) -> None:
        backend = Qwen3AsrBackend(engine="transformers", device_map="cpu")
        self.assertEqual(backend.transcribe(np.zeros(64, dtype=np.int16), "de", True).text, "")


# --------------------------------------------------------------------------- #
# Registry
# --------------------------------------------------------------------------- #


class RegistryTest(unittest.TestCase):
    def test_unknown_backend_rejected(self) -> None:
        with self.assertRaises(ValueError) as ctx:
            create_backend("does-not-exist", argparse.Namespace())
        self.assertIn("whisper", str(ctx.exception))

    def test_backend_names(self) -> None:
        self.assertEqual(list(BACKEND_NAMES), ["whisper", "qwen3-asr", "nemotron"])

    def test_create_qwen_backend_from_namespace(self) -> None:
        _FakeQwenAsrModel.instances = []
        saved = sys.modules.get("qwen_asr")
        _install_fake_qwen_module()
        try:
            args = argparse.Namespace(
                qwen_model="Qwen/Qwen3-ASR-0.6B",
                qwen_engine="vllm",
                qwen_device_map="cuda:0",
                qwen_dtype="bfloat16",
                qwen_attn="",
                qwen_max_new_tokens=128,
                qwen_gpu_memory_utilization=0.6,
                qwen_stream=False,
                qwen_stream_chunk_sec=2.0,
                qwen_unfixed_chunks=2,
                qwen_unfixed_tokens=5,
                cpu_threads=0,
            )
            backend = create_backend("qwen3-asr", args)
            self.assertIsInstance(backend, SttBackend)
            self.assertEqual(backend.model_name, "Qwen/Qwen3-ASR-0.6B")
        finally:
            if saved is None:
                sys.modules.pop("qwen_asr", None)
            else:
                sys.modules["qwen_asr"] = saved

    def test_create_nemotron_backend_from_namespace(self) -> None:
        args = argparse.Namespace(
            nemotron_url="http://127.0.0.1:9999/",
            nemotron_model="salm",
            nemotron_mode="chat",
            nemotron_instruction="",
            nemotron_api_key="",
            nemotron_timeout=30.0,
            nemotron_partials=True,
        )
        backend = create_backend("nemotron", args)
        self.assertEqual(backend.base_url, "http://127.0.0.1:9999")
        self.assertTrue(backend.partials)


if __name__ == "__main__":
    unittest.main()
