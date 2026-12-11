#!/usr/bin/env python3
"""
Lokaler Text-zu-Text-Übersetzungsserver (NLLB-200) für den Live-Chat-Übersetzer.

Die Erweiterung kann statt eines Chat-LLM auch ein dediziertes NMT-Modell nutzen.
NLLB-200 übersetzt 200 Sprachen, braucht keine Prompt-Formatierung und liefert
pro Nachricht deterministische Ergebnisse – ideal für viele kurze Chat-Zeilen.

    python mt_server.py --model facebook/nllb-200-3.3B --device cuda --dtype float16

API (Standard: http://127.0.0.1:8766):

    GET  /health     -> {"ok": true, "model": "...", "languages": 60}
    POST /translate  {"texts": ["..."], "source": "ja", "target": "de"}
                     -> {"translations": ["..."], "source": "jpn_Jpan", "target": "deu_Latn"}

Sprachcodes dürfen ISO-639-1 (``ja``, ``de``, ``zh-TW``) oder FLORES-200
(``jpn_Jpan``) sein. ``source: "auto"`` nutzt die automatische Spracherkennung,
falls ``langdetect`` installiert ist, sonst ``--default-source``.
"""

from __future__ import annotations

import argparse
import logging
import threading
import time
from dataclasses import dataclass, field
from typing import List, Optional

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from nllb_languages import is_flores_code, supported_iso_codes, to_flores, to_iso

LOG = logging.getLogger("ytlt.mt")

# --------------------------------------------------------------------------- #
# Spracherkennung (optional)
# --------------------------------------------------------------------------- #

try:  # pragma: no cover - optionale Abhängigkeit
    from langdetect import DetectorFactory, detect  # type: ignore

    DetectorFactory.seed = 0
    HAS_LANGDETECT = True
except Exception:  # pragma: no cover
    detect = None  # type: ignore
    HAS_LANGDETECT = False


# --------------------------------------------------------------------------- #
# Übersetzer
# --------------------------------------------------------------------------- #


@dataclass
class Translator:
    """Dünne Hülle um ein Hugging-Face-Seq2Seq-Modell.

    ``language_scheme`` steuert die Codes: ``flores`` für NLLB (``jpn_Jpan``),
    ``iso`` für Modelle wie M2M-100, deren Tokenizer ISO-Codes erwartet (``ja``).
    """

    model_name: str = "facebook/nllb-200-3.3B"
    device: str = "auto"
    dtype: str = "float16"
    batch_size: int = 16
    max_length: int = 256
    num_beams: int = 4
    default_source: str = "eng_Latn"
    language_scheme: str = "flores"

    model: object = None
    tokenizer: object = None
    torch_device: str = "cpu"
    torch_dtype: object = None
    lock: threading.Lock = field(default_factory=threading.Lock)

    def load(self) -> None:
        import torch  # type: ignore
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer  # type: ignore

        started = time.time()
        dtypes = {"float16": torch.float16, "bfloat16": torch.bfloat16, "float32": torch.float32}
        torch_dtype = dtypes.get(str(self.dtype).lower(), torch.float16)

        if self.device == "auto":
            self.torch_device = "cuda" if torch.cuda.is_available() else "cpu"
        else:
            self.torch_device = "cuda" if str(self.device).startswith("cuda") else "cpu"
        if self.torch_device == "cpu" and torch_dtype == torch.float16:
            LOG.warning("float16 ist auf der CPU nicht sinnvoll – nutze float32")
            torch_dtype = torch.float32

        self.torch_dtype = torch_dtype
        LOG.info("Lade %s (device=%s, dtype=%s) …", self.model_name, self.torch_device, torch_dtype)
        self.tokenizer = AutoTokenizer.from_pretrained(self.model_name)
        self.model = AutoModelForSeq2SeqLM.from_pretrained(
            self.model_name, **self._dtype_kwargs(torch_dtype)
        )
        self.model.to(self.torch_device)
        self.model.eval()
        LOG.info("Modell bereit nach %.1fs", time.time() - started)

    @staticmethod
    def _dtype_kwargs(torch_dtype) -> dict:
        """``dtype`` ab transformers 4.56, davor ``torch_dtype``."""
        try:
            import transformers  # type: ignore

            major, minor = (int(part) for part in transformers.__version__.split(".")[:2])
            if (major, minor) >= (4, 56):
                return {"dtype": torch_dtype}
        except Exception:
            pass
        return {"torch_dtype": torch_dtype}

    # -- Sprachen -----------------------------------------------------------

    def known_languages(self) -> set:
        table = getattr(self.tokenizer, "lang_code_to_id", None)
        return set(table.keys()) if table else set()

    def _code_for(self, value: Optional[str]) -> Optional[str]:
        """Wandelt einen Code in das Schema dieses Modells."""
        if value is None:
            return None
        text = str(value).strip()
        if not text or text.lower() in {"auto", "detect", "none", "und"}:
            return None
        if self.language_scheme == "iso":
            if is_flores_code(text):
                return to_iso(text)
            return text.replace("_", "-").split("-")[0].lower()
        return to_flores(text)

    def resolve_target(self, code: str) -> str:
        resolved = self._code_for(code)
        if not resolved:
            raise ValueError(f"Unbekannte Zielsprache '{code}'")
        known = self.known_languages()
        if known and resolved not in known:
            raise ValueError(
                f"Sprache '{resolved}' kennt das Modell nicht (unterstützt: {len(known)} Codes)"
            )
        return resolved

    def resolve_source(self, code: Optional[str], sample: str) -> str:
        resolved = self._code_for(code)
        if resolved:
            return resolved
        if HAS_LANGDETECT and sample.strip():
            try:
                detected = self._code_for(detect(sample))
                if detected:
                    LOG.debug("Spracherkennung: %s", detected)
                    return detected
            except Exception:
                pass
        return self.default_source

    # -- Übersetzung --------------------------------------------------------

    def translate(self, texts: List[str], source: Optional[str], target: str) -> tuple:
        if self.model is None or self.tokenizer is None:  # pragma: no cover
            raise RuntimeError("Modell nicht geladen")

        target_code = self.resolve_target(target)
        sample = " ".join(texts[:3])
        source_code = self.resolve_source(source, sample)

        import torch  # type: ignore

        forced_bos = self.tokenizer.convert_tokens_to_ids(target_code)
        results: List[str] = []

        with self.lock:
            self.tokenizer.src_lang = source_code
            for start in range(0, len(texts), self.batch_size):
                chunk = texts[start : start + self.batch_size]
                batch = self.tokenizer(
                    chunk,
                    return_tensors="pt",
                    padding=True,
                    truncation=True,
                    max_length=self.max_length,
                ).to(self.torch_device)

                with torch.inference_mode():
                    generated = self.model.generate(
                        **batch,
                        forced_bos_token_id=forced_bos,
                        max_length=self.max_length,
                        num_beams=self.num_beams,
                        early_stopping=True,
                    )
                decoded = self.tokenizer.batch_decode(generated, skip_special_tokens=True)
                results.extend(text.strip() for text in decoded)

        return results, source_code, target_code


# --------------------------------------------------------------------------- #
# FastAPI
# --------------------------------------------------------------------------- #

app = FastAPI(title="YTLT Local NMT", version="1.0.0")


@dataclass
class AppState:
    translator: Optional[Translator] = None
    started_at: float = field(default_factory=time.time)


STATE = AppState()


class TranslateRequest(BaseModel):
    texts: List[str] = Field(default_factory=list)
    source: Optional[str] = None
    target: str = "deu_Latn"


@app.get("/health")
async def health() -> JSONResponse:
    tr = STATE.translator
    if tr is None:
        return JSONResponse({"ok": False, "error": "Modell nicht geladen"}, status_code=503)
    return JSONResponse(
        {
            "ok": True,
            "model": tr.model_name,
            "device": tr.torch_device,
            "dtype": str(tr.dtype),
            "batchSize": tr.batch_size,
            "numBeams": tr.num_beams,
            "autodetect": HAS_LANGDETECT,
            "defaultSource": tr.default_source,
            "languageScheme": getattr(tr, "language_scheme", "flores"),
            "languages": len(tr.known_languages()) or len(supported_iso_codes()),
            "uptimeSec": round(time.time() - STATE.started_at, 1),
        }
    )


@app.post("/translate")
async def translate(request: TranslateRequest) -> JSONResponse:
    tr = STATE.translator
    if tr is None:
        raise HTTPException(status_code=503, detail="Modell nicht geladen")

    texts = [text if isinstance(text, str) else str(text) for text in request.texts]
    if not texts:
        raise HTTPException(status_code=400, detail="texts ist leer")

    cleaned = [text.strip() for text in texts]
    # Leere Zeilen überspringen, aber die Reihenfolge erhalten.
    indices = [i for i, text in enumerate(cleaned) if text]
    if not indices:
        return JSONResponse(
            {"translations": cleaned, "source": None, "target": to_flores(request.target), "ms": 0}
        )

    started = time.time()
    try:
        import asyncio

        translated, source_code, target_code = await asyncio.to_thread(
            tr.translate, [cleaned[i] for i in indices], request.source, request.target
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - Laufzeitfehler des Modells
        LOG.exception("Übersetzung fehlgeschlagen")
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    output = list(cleaned)
    for slot, value in zip(indices, translated):
        output[slot] = value

    return JSONResponse(
        {
            "translations": output,
            "source": source_code,
            "target": target_code,
            "ms": round((time.time() - started) * 1000),
        }
    )


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Lokaler NLLB-Übersetzungsserver")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--model", default="facebook/nllb-200-3.3B", help="HF-Repo oder lokaler Pfad")
    parser.add_argument("--device", default="auto", help="auto | cuda | cpu")
    parser.add_argument("--dtype", default="float16", choices=["float16", "bfloat16", "float32"])
    parser.add_argument("--batch-size", type=int, default=16, help="Texte pro Modellaufruf")
    parser.add_argument("--max-length", type=int, default=256, help="Token-Limit pro Text")
    parser.add_argument("--beams", type=int, default=4, help="Beam-Suche (1 = greedy, schneller)")
    parser.add_argument(
        "--default-source",
        default=None,
        help="Quellsprache, wenn 'auto' nicht erkannt werden kann (ISO oder FLORES; Standard je Schema)",
    )
    parser.add_argument(
        "--language-scheme",
        default="flores",
        choices=["flores", "iso"],
        help="flores für NLLB, iso für M2M-100 & Co.",
    )
    parser.add_argument("--log-level", default="info", choices=["debug", "info", "warning", "error"])
    return parser.parse_args()


def _default_source_for(scheme: str, value: Optional[str]) -> str:
    if not value:
        return "en" if scheme == "iso" else "eng_Latn"
    if scheme == "iso":
        if is_flores_code(value):
            return to_iso(value) or "en"
        return str(value).replace("_", "-").split("-")[0].lower()
    return to_flores(value) or "eng_Latn"


def main() -> None:
    args = parse_args()
    logging.basicConfig(level=getattr(logging, args.log_level.upper()), format="%(asctime)s %(levelname)s %(message)s")

    scheme = "iso" if args.language_scheme == "iso" else "flores"
    default_source = _default_source_for(scheme, args.default_source)

    translator = Translator(
        model_name=args.model,
        device=args.device,
        dtype=args.dtype,
        batch_size=max(1, args.batch_size),
        max_length=max(16, args.max_length),
        num_beams=max(1, args.beams),
        default_source=default_source,
        language_scheme=scheme,
    )
    try:
        translator.load()
    except ImportError as exc:  # pragma: no cover
        LOG.error("Fehlende Pakete (%s). Installation: pip install -r server/requirements-mt.txt", exc)
        raise SystemExit(1) from None
    except Exception as exc:  # pragma: no cover
        LOG.error("Modell konnte nicht geladen werden: %s", exc)
        raise SystemExit(1) from None

    STATE.translator = translator
    STATE.started_at = time.time()

    if not HAS_LANGDETECT:
        LOG.warning("langdetect fehlt – 'source: auto' nutzt immer %s", default_source)

    LOG.info("NMT-Server läuft auf http://%s:%s (Modell: %s)", args.host, args.port, args.model)
    uvicorn.run(app, host=args.host, port=args.port, log_level=args.log_level)


if __name__ == "__main__":
    main()
