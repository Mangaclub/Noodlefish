"""faster-whisper-Backend (bisheriges Standardverhalten)."""

from __future__ import annotations

import logging
import threading
import time
from typing import Optional

import numpy as np

from .base import SAMPLE_RATE, SegmentResult, SttBackend, SttBackendError, normalize_language

LOG = logging.getLogger("ytlt.stt.whisper")


class WhisperBackend(SttBackend):
    name = "whisper"

    def __init__(
        self,
        model: str = "large-v3-turbo",
        device: str = "auto",
        compute_type: str = "default",
        cpu_threads: int = 0,
        beam_size: int = 2,
        initial_prompt: Optional[str] = None,
        default_language: Optional[str] = None,
    ) -> None:
        try:
            from faster_whisper import WhisperModel  # type: ignore
        except ImportError as exc:  # pragma: no cover - Umgebungsabhängig
            raise SttBackendError(
                "faster-whisper fehlt. Installation: pip install -r server/requirements.txt"
            ) from exc

        started = time.time()
        LOG.info("Lade Whisper-Modell %s (device=%s, compute_type=%s) …", model, device, compute_type)
        self.model = WhisperModel(model, device=device, compute_type=compute_type, cpu_threads=cpu_threads)
        self.model_name = model
        self.beam_size = max(1, beam_size)
        self.initial_prompt = initial_prompt
        self.default_language = normalize_language(default_language)
        self._lock = threading.Lock()
        LOG.info("Modell bereit nach %.1fs", time.time() - started)

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        if pcm.size < SAMPLE_RATE // 8:  # < 125 ms
            return SegmentResult(text="", language=normalize_language(language))

        audio = pcm.astype(np.float32) / 32768.0
        kwargs = dict(
            language=normalize_language(language) or self.default_language,
            beam_size=self.beam_size if final else 1,
            vad_filter=False,
            condition_on_previous_text=False,
            without_timestamps=True,
            temperature=0.0,
        )
        if self.initial_prompt:
            kwargs["initial_prompt"] = self.initial_prompt

        with self._lock:
            segments, info = self.model.transcribe(audio, **kwargs)
            text = " ".join(segment.text.strip() for segment in segments).strip()

        return SegmentResult(
            text=text,
            language=getattr(info, "language", None),
            duration=round(float(pcm.size) / SAMPLE_RATE, 2),
        )
