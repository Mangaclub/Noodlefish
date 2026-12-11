"""Tests für den NMT-Server (NLLB) ohne Modellgewichte.

Aufruf:  python -m unittest discover -s server/tests
"""

from __future__ import annotations

import json
import pathlib
import socket
import sys
import threading
import time
import types
import unittest
import urllib.error
import urllib.request

SERVER_DIR = pathlib.Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

import mt_server  # noqa: E402
from nllb_languages import is_flores_code, supported_iso_codes, to_flores, to_iso  # noqa: E402


class LanguageMappingTest(unittest.TestCase):
    def test_iso_to_flores(self) -> None:
        self.assertEqual(to_flores("ja"), "jpn_Jpan")
        self.assertEqual(to_flores("de"), "deu_Latn")
        self.assertEqual(to_flores("zh"), "zho_Hans")
        self.assertEqual(to_flores("zh-TW"), "zho_Hant")
        self.assertEqual(to_flores("zh_CN"), "zho_Hans")
        self.assertEqual(to_flores("pt-BR"), "por_Latn")
        self.assertEqual(to_flores("fil"), "tgl_Latn")
        self.assertEqual(to_flores("no"), "nob_Latn")
        self.assertEqual(to_flores("yue"), "yue_Hant")

    def test_flores_passthrough_and_unknown(self) -> None:
        self.assertTrue(is_flores_code("jpn_Jpan"))
        self.assertEqual(to_flores("jpn_Jpan"), "jpn_Jpan")
        self.assertIsNone(to_flores("auto"))
        self.assertIsNone(to_flores(""))
        self.assertIsNone(to_flores(None))
        self.assertIsNone(to_flores("klingon"))
        self.assertEqual(to_iso("jpn_Jpan"), "ja")

    def test_catalog_is_mapped(self) -> None:
        codes = supported_iso_codes()
        for code in ("de", "en", "ja", "ko", "zh", "ar", "ru", "pt", "tr"):
            self.assertIn(code, codes)
        self.assertGreater(len(codes), 50)


class ResolveLanguageTest(unittest.TestCase):
    def make_translator(self) -> mt_server.Translator:
        translator = mt_server.Translator()
        translator.tokenizer = types.SimpleNamespace(
            lang_code_to_id={"deu_Latn": 1, "jpn_Jpan": 2, "eng_Latn": 3}
        )
        return translator

    def test_known_and_unknown_target(self) -> None:
        translator = self.make_translator()
        self.assertEqual(translator.resolve_target("de"), "deu_Latn")
        self.assertEqual(translator.resolve_target("deu_Latn"), "deu_Latn")
        with self.assertRaises(ValueError):
            translator.resolve_target("sw")
        with self.assertRaises(ValueError):
            translator.resolve_target("kein-code")

    def test_source_falls_back_to_default(self) -> None:
        translator = self.make_translator()
        translator.default_source = "eng_Latn"
        saved = mt_server.HAS_LANGDETECT
        mt_server.HAS_LANGDETECT = False
        try:
            self.assertEqual(translator.resolve_source(None, ""), "eng_Latn")
            self.assertEqual(translator.resolve_source("ja", ""), "jpn_Jpan")
        finally:
            mt_server.HAS_LANGDETECT = saved

    def test_iso_scheme_for_m2m(self) -> None:
        translator = mt_server.Translator(language_scheme="iso")
        translator.tokenizer = types.SimpleNamespace(lang_code_to_id={"de": 1, "ja": 2})
        self.assertEqual(translator.resolve_target("ja"), "ja")
        self.assertEqual(translator.resolve_target("jpn_Jpan"), "ja")
        self.assertEqual(translator.resolve_target("de-AT"), "de")
        with self.assertRaises(ValueError):
            translator.resolve_target("sw")

    def test_default_source_per_scheme(self) -> None:
        self.assertEqual(mt_server._default_source_for("flores", None), "eng_Latn")
        self.assertEqual(mt_server._default_source_for("iso", None), "en")
        self.assertEqual(mt_server._default_source_for("flores", "ja"), "jpn_Jpan")
        self.assertEqual(mt_server._default_source_for("iso", "jpn_Jpan"), "ja")


class StubTranslator:
    model_name = "stub-nllb"
    torch_device = "cpu"
    dtype = "float32"
    batch_size = 8
    num_beams = 2
    default_source = "eng_Latn"
    language_scheme = "flores"

    def __init__(self) -> None:
        self.calls = []

    def known_languages(self) -> set:
        return {"jpn_Jpan", "deu_Latn", "eng_Latn"}

    def translate(self, texts, source, target):
        self.calls.append({"texts": list(texts), "source": source, "target": target})
        if target == "unknown":
            raise ValueError("Unbekannte Zielsprache 'unknown'")
        return [f"DE<{text}>" for text in texts], "jpn_Jpan", "deu_Latn"


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class EndpointTest(unittest.TestCase):
    def setUp(self) -> None:
        self.stub = StubTranslator()
        mt_server.STATE.translator = self.stub
        self.port = free_port()
        config = mt_server.uvicorn.Config(
            mt_server.app, host="127.0.0.1", port=self.port, log_level="warning"
        )
        self.server = mt_server.uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)
        self.thread.start()
        deadline = time.time() + 20
        while not self.server.started and time.time() < deadline:
            time.sleep(0.05)
        self.assertTrue(self.server.started, "Testserver startet nicht")

    def tearDown(self) -> None:
        self.server.should_exit = True
        self.thread.join(timeout=10)
        mt_server.STATE.translator = None

    def post(self, payload):
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/translate",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read().decode())
        except urllib.error.HTTPError as exc:
            return exc.code, json.loads(exc.read().decode())

    def test_health(self) -> None:
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/health", timeout=5) as response:
            data = json.loads(response.read().decode())
        self.assertTrue(data["ok"])
        self.assertEqual(data["model"], "stub-nllb")
        self.assertEqual(data["numBeams"], 2)

    def test_translate_batch_keeps_order_and_empty_slots(self) -> None:
        status, data = self.post({"texts": ["こんにちは", "", "ありがとう"], "source": "ja", "target": "de"})
        self.assertEqual(status, 200)
        self.assertEqual(data["translations"][0], "DE<こんにちは>")
        self.assertEqual(data["translations"][1], "")
        self.assertEqual(data["translations"][2], "DE<ありがとう>")
        self.assertEqual(data["source"], "jpn_Jpan")

        call = self.stub.calls[-1]
        self.assertEqual(call["texts"], ["こんにちは", "ありがとう"])
        self.assertEqual(call["target"], "de")

    def test_translate_rejects_empty_and_unknown_target(self) -> None:
        status, _ = self.post({"texts": [], "target": "de"})
        self.assertEqual(status, 400)

        status, data = self.post({"texts": ["hallo"], "target": "unknown"})
        self.assertEqual(status, 400)
        self.assertIn("Unbekannte", data["detail"])

    def test_translate_without_model(self) -> None:
        mt_server.STATE.translator = None
        status, _ = self.post({"texts": ["hallo"], "target": "de"})
        self.assertEqual(status, 503)


if __name__ == "__main__":
    unittest.main()
