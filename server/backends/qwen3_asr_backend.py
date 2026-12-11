"""Qwen3-ASR-Backend (Qwen3-ASR-0.6B / 1.7B, https://github.com/QwenLM/Qwen3-ASR).

Zwei Engines:

* ``transformers`` – ``Qwen3ASRModel.from_pretrained(...)``, läuft überall, kein vLLM nötig.
* ``vllm`` – ``Qwen3ASRModel.LLM(...)``, deutlich schneller und die einzige Engine mit
  nativer Streaming-Erkennung (``init_streaming_state`` / ``streaming_transcribe``).

Beide unterstützen die Sprachumschaltung über ISO-Codes, die intern auf die von Qwen
erwarteten englischen Sprachnamen abgebildet werden.
"""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Dict, Optional

import numpy as np

from .base import SAMPLE_RATE, SegmentResult, SttBackend, SttBackendError, StreamSession, normalize_language

LOG = logging.getLogger("ytlt.stt.qwen3asr")

# ISO-Code -> Sprachname, den Qwen3-ASR erwartet (52 Sprachen/Dialekte).
QWEN_LANGUAGE_NAMES = {
    "zh": "Chinese",
    "zh-cn": "Chinese",
    "zh-tw": "Chinese",
    "en": "English",
    "yue": "Cantonese",
    "ar": "Arabic",
    "de": "German",
    "fr": "French",
    "es": "Spanish",
    "pt": "Portuguese",
    "id": "Indonesian",
    "it": "Italian",
    "ko": "Korean",
    "ru": "Russian",
    "th": "Thai",
    "vi": "Vietnamese",
    "ja": "Japanese",
    "tr": "Turkish",
    "hi": "Hindi",
    "ms": "Malay",
    "nl": "Dutch",
    "sv": "Swedish",
    "da": "Danish",
    "fi": "Finnish",
    "pl": "Polish",
    "cs": "Czech",
    "fil": "Filipino",
    "tl": "Filipino",
    "fa": "Persian",
    "el": "Greek",
    "hu": "Hungarian",
    "mk": "Macedonian",
    "ro": "Romanian",
}


def qwen_language_name(code: Optional[str]) -> Optional[str]:
    """Bildet einen Sprachcode auf den Qwen-Sprachnamen ab (``None`` = automatisch)."""
    normalized = normalize_language(code)
    if not normalized:
        return None
    key = normalized.lower()
    if key in QWEN_LANGUAGE_NAMES:
        return QWEN_LANGUAGE_NAMES[key]
    primary = key.split("-")[0]
    if primary in QWEN_LANGUAGE_NAMES:
        return QWEN_LANGUAGE_NAMES[primary]
    LOG.warning("Unbekannter Sprachcode '%s' – Qwen3-ASR erkennt die Sprache selbst", code)
    return None


def _to_float_mono(pcm: np.ndarray) -> np.ndarray:
    return pcm.astype(np.float32) / 32768.0


def _first_result(value: Any) -> Any:
    if isinstance(value, (list, tuple)):
        return value[0] if value else None
    return value


def _resolve_dtype(name: str):
    """Wandelt einen dtype-Namen in ein torch-dtype; ohne torch bleibt der Name."""
    try:
        import torch  # type: ignore
    except ImportError:
        return name
    return {
        "bfloat16": torch.bfloat16,
        "bf16": torch.bfloat16,
        "float16": torch.float16,
        "fp16": torch.float16,
        "float32": torch.float32,
        "fp32": torch.float32,
    }.get(str(name).lower(), torch.bfloat16)


class _QwenStreamSession(StreamSession):
    """Native Streaming-Erkennung eines Qwen3-ASR-vLLM-Modells."""

    def __init__(self, backend: "Qwen3AsrBackend", language: Optional[str]) -> None:
        self._backend = backend
        self._last_text = ""
        self._state = backend.model.init_streaming_state(
            unfixed_chunk_num=backend.unfixed_chunks,
            unfixed_token_num=backend.unfixed_tokens,
            chunk_size_sec=backend.stream_chunk_sec,
        )
        self.language = qwen_language_name(language)

    def feed(self, pcm: np.ndarray) -> Optional[SegmentResult]:
        if pcm.size == 0:
            return None
        with self._backend.lock:
            self._backend.model.streaming_transcribe(_to_float_mono(pcm), self._state)
            text = str(getattr(self._state, "text", "") or "").strip()
            language = getattr(self._state, "language", None) or self.language
        if not text or text == self._last_text:
            return None
        self._last_text = text
        return SegmentResult(text=text, language=language)

    def finish(self) -> Optional[SegmentResult]:
        with self._backend.lock:
            self._backend.model.finish_streaming_transcribe(self._state)
            text = str(getattr(self._state, "text", "") or "").strip()
            language = getattr(self._state, "language", None) or self.language
        if not text:
            return None
        self._last_text = text
        return SegmentResult(text=text, language=language)


class Qwen3AsrBackend(SttBackend):
    name = "qwen3-asr"

    def __init__(
        self,
        model: str = "Qwen/Qwen3-ASR-1.7B",
        engine: str = "transformers",
        device_map: str = "cuda:0",
        dtype: str = "bfloat16",
        attn_implementation: Optional[str] = None,
        max_new_tokens: int = 256,
        gpu_memory_utilization: float = 0.8,
        stream: bool = False,
        stream_chunk_sec: float = 2.0,
        unfixed_chunks: int = 2,
        unfixed_tokens: int = 5,
        cpu_threads: int = 0,
    ) -> None:
        try:
            import qwen_asr  # type: ignore  # noqa: F401
        except ImportError as exc:  # pragma: no cover - Umgebungsabhängig
            raise SttBackendError(
                "qwen-asr fehlt. Installation: pip install -U 'qwen-asr[vllm]' "
                "(oder ohne vLLM: pip install -U qwen-asr)"
            ) from exc

        self.engine = "vllm" if engine == "vllm" else "transformers"
        self.model_name = model
        self.stream_chunk_sec = max(0.5, float(stream_chunk_sec))
        self.unfixed_chunks = max(0, int(unfixed_chunks))
        self.unfixed_tokens = max(0, int(unfixed_tokens))
        self.lock = threading.Lock()
        self.max_new_tokens = max(32, int(max_new_tokens))

        if stream and self.engine != "vllm":
            LOG.warning("Streaming ist nur mit der vLLM-Engine verfügbar – Streaming wird deaktiviert")
            stream = False
        self._stream = bool(stream)

        started = time.time()
        LOG.info("Lade %s (engine=%s) …", model, self.engine)

        try:
            from qwen_asr import Qwen3ASRModel  # type: ignore
        except ImportError as exc:  # pragma: no cover - Umgebungsabhängig
            raise SttBackendError("qwen_asr.Qwen3ASRModel nicht verfügbar") from exc

        if self.engine == "vllm":
            kwargs: Dict[str, Any] = {
                "model": model,
                "gpu_memory_utilization": gpu_memory_utilization,
            }
            # Streaming braucht ein kleines Token-Budget, lange Segmente ein großes.
            kwargs["max_new_tokens"] = 32 if self._stream else self.max_new_tokens
            if cpu_threads:
                kwargs["cpu_threads"] = cpu_threads
            self.model = Qwen3ASRModel.LLM(**kwargs)
        else:
            kwargs = {
                "dtype": _resolve_dtype(dtype),
                "device_map": device_map or "cuda:0",
                "max_new_tokens": self.max_new_tokens,
            }
            if attn_implementation:
                kwargs["attn_implementation"] = attn_implementation
            self.model = Qwen3ASRModel.from_pretrained(model, **kwargs)

        LOG.info("Modell bereit nach %.1fs (Streaming: %s)", time.time() - started, self._stream)

    @property
    def supports_stream(self) -> bool:
        return self._stream

    def open_stream(self, language: Optional[str]) -> StreamSession:
        if not self._stream:
            raise SttBackendError("Streaming ist für dieses Backend deaktiviert (--qwen-stream)")
        return _QwenStreamSession(self, language)

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        if pcm.size < SAMPLE_RATE // 8:  # < 125 ms
            return SegmentResult(text="", language=normalize_language(language))

        name = qwen_language_name(language)
        audio = (_to_float_mono(pcm), SAMPLE_RATE)

        with self.lock:
            try:
                results: Any = self.model.transcribe(audio=audio, language=name)
            except TypeError:
                # Ältere/abweichende Signaturen akzeptieren nur Listen.
                results = self.model.transcribe(audio=[audio], language=[name] if name else None)

        result = _first_result(results)
        text = str(getattr(result, "text", "") or "").strip()
        detected = getattr(result, "language", None) or name
        return SegmentResult(
            text=text,
            language=detected,
            duration=round(float(pcm.size) / SAMPLE_RATE, 2),
        )
