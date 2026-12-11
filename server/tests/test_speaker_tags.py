"""Tests für die Sprecher-Tags (ohne Modellgewichte).

Aufruf:  python -m unittest discover -s server/tests
"""

from __future__ import annotations

import pathlib
import sys
import unittest

SERVER_DIR = pathlib.Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from backends.nemotron_backend import SPEAKER_TAG_INSTRUCTION, NemotronBackend  # noqa: E402
from speaker_tags import split_speaker  # noqa: E402


class SplitSpeakerTest(unittest.TestCase):
    def test_spk_tag_is_zero_based(self) -> None:
        self.assertEqual(split_speaker("<spk:0> Hallo Welt"), (1, "Hallo Welt"))
        self.assertEqual(split_speaker("<spk:2> Dritter"), (3, "Dritter"))

    def test_bracket_and_prefix_forms(self) -> None:
        self.assertEqual(split_speaker("[Speaker 2] Text"), (2, "Text"))
        self.assertEqual(split_speaker("(speaker 4) hi"), (4, "hi"))
        self.assertEqual(split_speaker("Sprecher 3: Text"), (3, "Text"))
        self.assertEqual(split_speaker("SPEAKER 1 - Text"), (1, "Text"))

    def test_text_without_tag_stays_untouched(self) -> None:
        self.assertEqual(split_speaker("Einfach nur Text"), (None, "Einfach nur Text"))
        self.assertEqual(split_speaker(""), (None, ""))
        self.assertEqual(split_speaker(None), (None, ""))

    def test_inline_tags_are_removed(self) -> None:
        # Mehrere Sprecher pro Segment: Tag bleibt nicht im Untertitel stehen.
        self.assertEqual(split_speaker("A <spk:1> B"), (None, "A B"))

    def test_tag_only_segment_becomes_empty(self) -> None:
        # Reines Tag darf keinen leeren Untertitel erzeugen (Server verwirft ihn).
        self.assertEqual(split_speaker("<spk:0>"), (1, ""))

    def test_absurd_numbers_are_ignored(self) -> None:
        self.assertEqual(split_speaker("<spk:99> Text"), (None, "Text"))


class NemotronSpeakerTest(unittest.TestCase):
    def test_capability_is_advertised(self) -> None:
        backend = NemotronBackend(base_url="http://127.0.0.1:1")
        self.assertTrue(backend.describe()["speakerTags"])
        self.assertFalse(NemotronBackend(base_url="http://127.0.0.1:1", speakers=False).speakers)

    def test_speaker_instruction_is_appended_once(self) -> None:
        backend = NemotronBackend(base_url="http://127.0.0.1:1", speakers=True)
        self.assertIn("<spk:0>", backend._instruction)
        self.assertTrue(backend._instruction.endswith(SPEAKER_TAG_INSTRUCTION.strip()))

        custom = NemotronBackend(base_url="http://127.0.0.1:1", speakers=True, instruction="Add <spk:0> tags.")
        self.assertEqual(custom._instruction, "Add <spk:0> tags.")


if __name__ == "__main__":
    unittest.main()
