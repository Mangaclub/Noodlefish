"""Tests fuer den Modelldownload (ohne Netzwerk).

Aufruf:  python -m unittest discover -s server/tests
"""

from __future__ import annotations

import pathlib
import sys
import unittest

SERVER_DIR = pathlib.Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from download_models import repo_dir_name  # noqa: E402


class RepoDirNameTest(unittest.TestCase):
    def test_repo_id_uses_last_segment(self) -> None:
        self.assertEqual(repo_dir_name("facebook/nllb-200-3.3B"), "nllb-200-3.3B")
        self.assertEqual(repo_dir_name("facebook/nllb-200-distilled-600M"), "nllb-200-distilled-600M")
        self.assertEqual(repo_dir_name("Qwen/Qwen3-ASR-0.6B"), "Qwen3-ASR-0.6B")

    def test_windows_path_and_spaces(self) -> None:
        self.assertEqual(repo_dir_name(r"C:\models\mein modell"), "mein-modell")
        self.assertEqual(repo_dir_name("C:/models/m2m100_418M/"), "m2m100_418M")

    def test_empty_falls_back(self) -> None:
        self.assertEqual(repo_dir_name(""), "model")
        self.assertEqual(repo_dir_name("   "), "model")


if __name__ == "__main__":
    unittest.main()
