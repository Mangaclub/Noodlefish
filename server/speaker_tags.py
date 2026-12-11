"""Sprecher-Kennungen aus Transkripten herausloesen.

Manche Modelle (z. B. Nemotron 3.5 Transcribe per Instruktion) stellen jedem
Sprecherwechsel ein Tag voran: ``<spk:0>``, ``[Speaker 2]`` oder ``Sprecher 2:``.
Der Server schickt die Nummer als eigenes Feld ``speaker`` (1-basiert) mit und
entfernt das Tag aus dem Text.
"""

from __future__ import annotations

import re
from typing import Optional, Tuple

# Reihenfolge ist relevant: erst die expliziten Tag-Formen, dann Praefixe.
_PATTERNS = (
    re.compile(r"^\s*<spk:(\d+)>\s*", re.IGNORECASE),
    re.compile(r"^\s*\[\s*(?:speaker|sprecher|spk)\s*(\d+)\s*\]\s*:?\s*", re.IGNORECASE),
    re.compile(r"^\s*\(\s*(?:speaker|sprecher|spk)\s*(\d+)\s*\)\s*:?\s*", re.IGNORECASE),
    re.compile(r"^\s*(?:speaker|sprecher)\s*(\d+)\s*[:.\-]\s*", re.IGNORECASE),
)

# Entfernt verbleibende Tags mitten im Text (z. B. bei mehreren Sprechern pro Segment).
_INLINE_TAG = re.compile(r"<spk:\d+>", re.IGNORECASE)

_MAX_SPEAKERS = 12


def split_speaker(text: Optional[str]) -> Tuple[Optional[int], str]:
    """Liefert ``(sprecher_nummer, text_ohne_tags)``.

    ``sprecher_nummer`` ist ``None``, wenn kein Tag erkannt wurde. ``<spk:0>``
    (0-basiert, wie bei Nemotron) wird auf Sprecher 1 abgebildet.
    """
    raw = "" if text is None else str(text)
    if not raw.strip():
        return None, ""

    speaker: Optional[int] = None
    working = raw
    for index, pattern in enumerate(_PATTERNS):
        match = pattern.match(working)
        if not match:
            continue
        try:
            number = int(match.group(1))
        except (TypeError, ValueError):
            break
        candidate = number + 1 if index == 0 else number
        if 1 <= candidate <= _MAX_SPEAKERS:
            speaker = candidate
            working = working[match.end():]
        break

    cleaned = _INLINE_TAG.sub(" ", working)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return speaker, cleaned
