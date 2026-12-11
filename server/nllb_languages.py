"""Sprachcode-Abbildung für NLLB-200 (FLORES-200).

Die Erweiterung arbeitet mit ISO-639-1-Codes (``ja``, ``de``, ``zh-TW``), NLLB
erwartet FLORES-200-Codes (``jpn_Jpan``, ``deu_Latn``, ``zho_Hant``). Dieses
Modul kapselt die Abbildung in beide Richtungen und akzeptiert auch direkt
eingegebene FLORES-Codes.
"""

from __future__ import annotations

import re
from typing import Dict, Optional

# ISO-639-1 / Varianten -> FLORES-200
_ISO_TO_FLORES: Dict[str, str] = {
    "af": "afr_Latn",
    "am": "amh_Ethi",
    "ar": "arb_Arab",
    "az": "azj_Latn",
    "be": "bel_Cyrl",
    "bg": "bul_Cyrl",
    "bn": "ben_Beng",
    "bs": "bos_Latn",
    "ca": "cat_Latn",
    "cs": "ces_Latn",
    "cy": "cym_Latn",
    "da": "dan_Latn",
    "de": "deu_Latn",
    "el": "ell_Grek",
    "en": "eng_Latn",
    "eo": "epo_Latn",
    "es": "spa_Latn",
    "et": "est_Latn",
    "eu": "eus_Latn",
    "fa": "pes_Arab",
    "fi": "fin_Latn",
    "fil": "tgl_Latn",
    "tl": "tgl_Latn",
    "fr": "fra_Latn",
    "ga": "gle_Latn",
    "gl": "glg_Latn",
    "gu": "guj_Gujr",
    "he": "heb_Hebr",
    "hi": "hin_Deva",
    "hr": "hrv_Latn",
    "hu": "hun_Latn",
    "hy": "hye_Armn",
    "id": "ind_Latn",
    "is": "isl_Latn",
    "it": "ita_Latn",
    "ja": "jpn_Jpan",
    "ka": "kat_Geor",
    "kk": "kaz_Cyrl",
    "km": "khm_Khmr",
    "kn": "kan_Knda",
    "ko": "kor_Hang",
    "ky": "kir_Cyrl",
    "lo": "lao_Laoo",
    "lt": "lit_Latn",
    "lv": "lvs_Latn",
    "mk": "mkd_Cyrl",
    "ml": "mal_Mlym",
    "mn": "khk_Cyrl",
    "mr": "mar_Deva",
    "ms": "zsm_Latn",
    "my": "mya_Mymr",
    "ne": "npi_Deva",
    "nl": "nld_Latn",
    "no": "nob_Latn",
    "nb": "nob_Latn",
    "pa": "pan_Guru",
    "pl": "pol_Latn",
    "ps": "pbt_Arab",
    "pt": "por_Latn",
    "ro": "ron_Latn",
    "ru": "rus_Cyrl",
    "si": "sin_Sinh",
    "sk": "slk_Latn",
    "sl": "slv_Latn",
    "so": "som_Latn",
    "sq": "sqi_Latn",
    "sr": "srp_Cyrl",
    "sv": "swe_Latn",
    "sw": "swh_Latn",
    "ta": "tam_Taml",
    "te": "tel_Telu",
    "th": "tha_Thai",
    "tr": "tur_Latn",
    "uk": "ukr_Cyrl",
    "ur": "urd_Arab",
    "uz": "uzn_Latn",
    "vi": "vie_Latn",
    "yue": "yue_Hant",
    "zh": "zho_Hans",
    "zh-cn": "zho_Hans",
    "zh-hans": "zho_Hans",
    "zh-tw": "zho_Hant",
    "zh-hant": "zho_Hant",
    "zh-hk": "zho_Hant",
    "zu": "zul_Latn",
}

# FLORES-200 -> ISO (nur für Anzeige/Protokoll)
_FLORES_TO_ISO: Dict[str, str] = {}
for _iso, _flores in _ISO_TO_FLORES.items():
    _FLORES_TO_ISO.setdefault(_flores, _iso)

_FLORES_PATTERN = re.compile(r"^[a-z]{3}_[A-Z][a-z]{3}$")


def is_flores_code(value: str) -> bool:
    return bool(_FLORES_PATTERN.match(value or ""))


def to_flores(code: Optional[str]) -> Optional[str]:
    """ISO- oder FLORES-Code -> FLORES-Code (``None`` bei unbekannt/auto)."""
    if code is None:
        return None
    text = str(code).strip()
    if not text or text.lower() in {"auto", "detect", "none", "und"}:
        return None
    if is_flores_code(text):
        return text
    key = text.replace("_", "-").lower()
    if key in _ISO_TO_FLORES:
        return _ISO_TO_FLORES[key]
    primary = key.split("-")[0]
    return _ISO_TO_FLORES.get(primary)


def to_iso(flores: Optional[str]) -> Optional[str]:
    if not flores:
        return None
    return _FLORES_TO_ISO.get(flores, flores)


def supported_iso_codes() -> list:
    return sorted({iso for iso in _ISO_TO_FLORES if "-" not in iso})
