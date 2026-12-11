"""Registry der verfügbaren STT-Backends."""

from __future__ import annotations

from typing import Any

from .base import (
    SAMPLE_RATE,
    SegmentResult,
    SttBackend,
    SttBackendError,
    StreamSession,
    normalize_language,
)

BACKEND_NAMES = ("whisper", "qwen3-asr", "nemotron")


def create_backend(kind: str, args: Any) -> SttBackend:
    """Erzeugt das gewählte Backend aus den CLI-Argumenten."""
    key = (kind or "whisper").strip().lower()

    if key in ("whisper", "faster-whisper", "faster_whisper"):
        from .whisper_backend import WhisperBackend

        return WhisperBackend(
            model=getattr(args, "model", "large-v3-turbo"),
            device=getattr(args, "device", "auto"),
            compute_type=getattr(args, "compute_type", "default"),
            cpu_threads=getattr(args, "cpu_threads", 0),
            beam_size=getattr(args, "beam_size", 2),
            initial_prompt=getattr(args, "initial_prompt", None) or None,
            default_language=getattr(args, "language", "") or None,
        )

    if key in ("qwen3-asr", "qwen3asr", "qwen3_asr", "qwen", "qwen3"):
        from .qwen3_asr_backend import Qwen3AsrBackend

        return Qwen3AsrBackend(
            model=getattr(args, "qwen_model", "Qwen/Qwen3-ASR-1.7B"),
            engine=getattr(args, "qwen_engine", "transformers"),
            device_map=getattr(args, "qwen_device_map", "cuda:0"),
            dtype=getattr(args, "qwen_dtype", "bfloat16"),
            attn_implementation=getattr(args, "qwen_attn", None) or None,
            max_new_tokens=getattr(args, "qwen_max_new_tokens", 256),
            gpu_memory_utilization=getattr(args, "qwen_gpu_memory_utilization", 0.8),
            stream=getattr(args, "qwen_stream", False),
            stream_chunk_sec=getattr(args, "qwen_stream_chunk_sec", 2.0),
            unfixed_chunks=getattr(args, "qwen_unfixed_chunks", 2),
            unfixed_tokens=getattr(args, "qwen_unfixed_tokens", 5),
            cpu_threads=getattr(args, "cpu_threads", 0),
        )

    if key in ("nemotron", "nemotron-transcribe", "nemotron3.5"):
        from .nemotron_backend import NemotronBackend

        return NemotronBackend(
            base_url=getattr(args, "nemotron_url", "http://127.0.0.1:8080"),
            model=getattr(args, "nemotron_model", "salm"),
            mode=getattr(args, "nemotron_mode", "chat"),
            instruction=getattr(args, "nemotron_instruction", None) or None,
            api_key=getattr(args, "nemotron_api_key", None) or None,
            timeout=getattr(args, "nemotron_timeout", 120.0),
            partials=getattr(args, "nemotron_partials", False),
            speakers=getattr(args, "nemotron_speakers", False),
        )

    raise ValueError(
        f"Unbekanntes Backend '{kind}'. Verfügbar: {', '.join(BACKEND_NAMES)}"
    )


__all__ = [
    "BACKEND_NAMES",
    "SAMPLE_RATE",
    "SegmentResult",
    "SttBackend",
    "SttBackendError",
    "StreamSession",
    "create_backend",
    "normalize_language",
]
