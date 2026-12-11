"""Gemeinsame Schnittstelle für alle STT-Backends des lokalen Servers.

Der WebSocket-Server kennt nur diese Abstraktion: ein Backend bekommt
16-kHz-PCM-Segmente und liefert Text plus erkannter Sprache zurück. Optional
kann es einen zustandsbehafteten Streaming-Kanal für partielle Ergebnisse
bereitstellen (z. B. Qwen3-ASR über vLLM).
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Dict, Optional

import numpy as np

SAMPLE_RATE = 16000

# Sprachen, die "auto" bedeuten.
_AUTO_VALUES = {"", "auto", "detect", "none", "null", "und"}


def normalize_language(value: Optional[str]) -> Optional[str]:
    """Vereinheitlicht Sprachangaben; ``None`` bedeutet automatische Erkennung."""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.lower() in _AUTO_VALUES:
        return None
    return text.replace("_", "-")


class SttBackendError(RuntimeError):
    """Ein Segment konnte nicht transkribiert werden."""


@dataclass(frozen=True)
class SegmentResult:
    """Ergebnis eines Segments."""

    text: str
    language: Optional[str] = None
    duration: Optional[float] = None

    def is_empty(self) -> bool:
        return not self.text.strip()


class StreamSession(ABC):
    """Zustandsbehaftete Streaming-Erkennung für ein einzelnes Segment."""

    @abstractmethod
    def feed(self, pcm: np.ndarray) -> Optional[SegmentResult]:
        """Fügt Audio hinzu und liefert den aktuellen Stand, falls er sich geändert hat."""

    @abstractmethod
    def finish(self) -> Optional[SegmentResult]:
        """Schließt das Segment ab und liefert das Endergebnis."""


class SttBackend(ABC):
    """Basisklasse aller Backends."""

    name: str = "base"
    model_name: str = ""

    #: Partielle Zwischenergebnisse sind teuer/fragwürdig (z. B. sehr große Modelle).
    partials: bool = True

    #: Das Modell kann Sprecher kennzeichnen (Tags wie ``<spk:0>``), wenn man es anweist.
    speaker_tags: bool = False

    @property
    def supports_stream(self) -> bool:
        return False

    @abstractmethod
    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        """Transkribiert ein vollständiges Segment (``final`` nur Informationsquelle)."""

    def open_stream(self, language: Optional[str]) -> StreamSession:
        raise SttBackendError(f"Backend '{self.name}' unterstützt kein Streaming")

    def probe(self) -> Optional[str]:
        """Optionale Erreichbarkeitsprüfung beim Start; Rückgabe ist eine Statuszeile."""
        return None

    def close(self) -> None:
        """Ressourcen freigeben."""

    def describe(self) -> Dict[str, Any]:
        return {
            "backend": self.name,
            "model": self.model_name,
            "streaming": self.supports_stream,
            "partials": self.partials,
            "speakerTags": self.speaker_tags,
        }
