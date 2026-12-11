"""Nemotron-3.5-Transcribe-Backend (NVIDIA, https://research.nvidia.com/labs/nemotron/NVIDIA-Nemotron-3.5-Transcribe/).

Nemotron 3.5 Transcribe ist ein Speech-LLM (Nemotron 3.5 Lightning 30B-A3B,
~4,3B aktive Parameter) und transkribiert komplette Aufnahmen – Streaming
meldet der Server ausdrücklich als ``streaming_unsupported``. Deshalb arbeitet
dieses Backend segmentweise auf den VAD-Segmenten des lokalen Servers.

Unterstützte Server (alle OpenAI-kompatibel):

* **NeMo-Speech.cpp** – ``nemo-speech serve --asr-model <gguf> --port 8080``
  (GGUF, läuft auch auf CPU/kleinen GPUs).
* **vLLM / Nemotron Transcribe NIM** – mit ``/v1/chat/completions``.
* Jeder andere Dienst mit ``/v1/audio/transcriptions`` (multipart WAV).

Zwei Modi:

* ``chat`` (Standard) – ``POST /v1/chat/completions`` mit ``input_audio`` und optionaler
  Instruktion (Transkriptionsstil, Fachbegriffe, Sprecher-Tags).
* ``transcriptions`` – ``POST /v1/audio/transcriptions`` als multipart WAV.

Das Backend benötigt außer ``numpy`` keine zusätzlichen Pakete.
"""

from __future__ import annotations

import base64
import io
import json
import logging
import time
import urllib.error
import urllib.request
import uuid
import wave
from typing import Any, Dict, Optional, Tuple

import numpy as np

from .base import SAMPLE_RATE, SegmentResult, SttBackend, SttBackendError, normalize_language

LOG = logging.getLogger("ytlt.stt.nemotron")

DEFAULT_INSTRUCTION = (
    "Produce a verbatim transcript of the audio. Preserve named entities, abbreviations, "
    "numbers, dates, measurements, acronyms, and technical terms as clearly as possible. "
    "Keep the same language as spoken and do not translate."
)

# Wird angehaengt, wenn Sprecherkennung gewuenscht ist (--nemotron-speakers).
SPEAKER_TAG_INSTRUCTION = (
    " Put a speaker tag like <spk:0> <spk:1> <spk:2> <spk:3> in front of each utterance "
    "at every speaker change."
)


def wav_bytes(pcm: np.ndarray, sample_rate: int = SAMPLE_RATE) -> bytes:
    """Packt PCM16-Mono in einen RIFF/WAVE-Container."""
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sample_rate)
        handle.writeframes(np.ascontiguousarray(pcm, dtype="<i2").tobytes())
    return buffer.getvalue()


def _multipart(fields: Dict[str, str], file_name: str, file_bytes: bytes) -> Tuple[bytes, str]:
    boundary = "----ytlt" + uuid.uuid4().hex
    chunks = []
    for key, value in fields.items():
        if value is None or value == "":
            continue
        chunks.append(
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{key}"\r\n\r\n'
                f"{value}\r\n"
            ).encode("utf-8")
        )
    chunks.append(
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{file_name}"\r\n'
            "Content-Type: audio/wav\r\n\r\n"
        ).encode("utf-8")
    )
    chunks.append(file_bytes)
    chunks.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


class NemotronBackend(SttBackend):
    name = "nemotron"
    speaker_tags = True

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:8080",
        model: str = "salm",
        mode: str = "chat",
        instruction: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout: float = 120.0,
        partials: bool = False,
        speakers: bool = False,
    ) -> None:
        self.base_url = (base_url or "http://127.0.0.1:8080").rstrip("/")
        self.model_name = model or "salm"
        self.mode = "transcriptions" if str(mode).lower().startswith("transcri") else "chat"
        self.api_key = api_key or None
        self.timeout = max(5.0, float(timeout))
        self.partials = bool(partials)
        self._instruction = (instruction or DEFAULT_INSTRUCTION).strip()
        self.speakers = bool(speakers)
        if self.speakers and "spk" not in self._instruction.lower():
            self._instruction = self._instruction + SPEAKER_TAG_INSTRUCTION

        if self.mode == "transcriptions" and instruction:
            LOG.warning(
                "--nemotron-instruction wird im Modus 'transcriptions' ignoriert "
                "(dort ist 'prompt' reines Word-Boosting). Nutze --nemotron-mode chat."
            )

    # -- HTTP ---------------------------------------------------------------

    def _headers(self, content_type: str) -> Dict[str, str]:
        headers = {"Content-Type": content_type, "Accept": "application/json"}
        if self.api_key:
            headers["Authorization"] = "Bearer " + self.api_key
        return headers

    def _request(self, url: str, body: bytes, content_type: str) -> Dict[str, Any]:
        request = urllib.request.Request(url, data=body, headers=self._headers(content_type), method="POST")
        started = time.time()
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                payload = response.read()
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                raw = exc.read().decode("utf-8", "replace")
                parsed = json.loads(raw)
                detail = (
                    (parsed.get("error") or {}).get("message") if isinstance(parsed, dict) else None
                ) or raw[:300]
            except Exception:
                detail = str(exc)
            raise SttBackendError(f"HTTP {exc.code} von {url}: {detail}") from exc
        except urllib.error.URLError as exc:
            raise SttBackendError(
                f"{self.base_url} nicht erreichbar ({exc.reason}). Läuft der Server "
                "(z. B. 'nemo-speech serve --asr-model <gguf>')?"
            ) from exc
        except TimeoutError as exc:
            raise SttBackendError(f"Zeitüberschreitung nach {self.timeout:.0f}s") from exc

        try:
            data = json.loads(payload.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise SttBackendError("Antwort ist kein JSON") from exc
        elapsed = time.time() - started
        LOG.debug("Antwort in %.2fs (%d Bytes)", elapsed, len(payload))
        return data if isinstance(data, dict) else {}

    # -- API ----------------------------------------------------------------

    def transcribe(self, pcm: np.ndarray, language: Optional[str], final: bool) -> SegmentResult:
        if pcm.size < 320:  # Server-Minimum: 320 Samples
            return SegmentResult(text="", language=normalize_language(language))

        code = normalize_language(language)
        audio = wav_bytes(pcm)

        if self.mode == "chat":
            text = self._transcribe_chat(audio, code)
        else:
            text = self._transcribe_upload(audio, code)

        return SegmentResult(
            text=text.strip(),
            language=code,
            duration=round(float(pcm.size) / SAMPLE_RATE, 2),
        )

    def _transcribe_chat(self, audio: bytes, language: Optional[str]) -> str:
        content = [{"type": "text", "text": self._instruction}]
        content.append(
            {
                "type": "input_audio",
                "input_audio": {"data": base64.b64encode(audio).decode("ascii"), "format": "wav"},
            }
        )
        body: Dict[str, Any] = {
            "model": self.model_name,
            "messages": [{"role": "user", "content": content}],
        }
        if language:
            body["language"] = language

        data = self._request(
            self.base_url + "/v1/chat/completions",
            json.dumps(body).encode("utf-8"),
            "application/json",
        )

        choices = data.get("choices") or []
        if not choices:
            return ""
        message = choices[0].get("message") or {}
        return str(message.get("content") or "")

    def _transcribe_upload(self, audio: bytes, language: Optional[str]) -> str:
        fields = {"response_format": "json"}
        if self.model_name and self.model_name != "salm":
            fields["model"] = self.model_name
        if language:
            fields["language"] = language

        body, content_type = _multipart(fields, "segment.wav", audio)
        data = self._request(self.base_url + "/v1/audio/transcriptions", body, content_type)
        return str(data.get("text") or "")

    def probe(self) -> Optional[str]:
        url = self.base_url + "/v1/models"
        request = urllib.request.Request(url, headers=self._headers("application/json"))
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                data = json.loads(response.read().decode("utf-8", "replace"))
        except Exception as exc:
            return f"Server {self.base_url} antwortet nicht ({exc}). Starte ihn z. B. mit 'nemo-speech serve'."
        models = data.get("data") if isinstance(data, dict) else None
        names = [m.get("id") for m in models or [] if isinstance(m, dict) and m.get("id")]
        return f"Server {self.base_url} erreichbar" + (f" (Modelle: {', '.join(names[:4])})" if names else "")
