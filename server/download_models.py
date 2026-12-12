"""Laedt die lokalen Modelle in ein Zielverzeichnis.

Wird von install-models.ps1 aufgerufen, laesst sich aber auch einzeln starten:

    python download_models.py --all --models-dir "%USERPROFILE%\\models"
    python download_models.py --nllb
    python download_models.py --nllb --nllb-repo facebook/nllb-200-distilled-600M
    python download_models.py --qwen --qwen-repo Qwen/Qwen3-ASR-0.6B
    python download_models.py --whisper --whisper-model large-v3-turbo

Bereits vorhandene Dateien werden wiederverwendet (resumierbar). Ohne Zielpfad
landen die Modelle unter ``%USERPROFILE%\\models``, damit der Server sie auch
ohne Internetzugang findet.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

DEFAULT_MODELS_DIR = Path(os.environ.get("USERPROFILE") or os.path.expanduser("~")) / "models"


def log(message: str) -> None:
    print(message, flush=True)


def target_dir(models_dir: Path, name: str) -> Path:
    path = models_dir / name
    path.mkdir(parents=True, exist_ok=True)
    return path


def repo_dir_name(repo: str) -> str:
    """Ordnername fuer ein Modell: letztes Pfad- oder Repo-Segment.

    ``facebook/nllb-200-3.3B`` -> ``nllb-200-3.3B`` (wie bisher),
    ``Qwen/Qwen3-ASR-0.6B`` -> ``Qwen3-ASR-0.6B``.
    """
    cleaned = str(repo).strip().replace("\\", "/").rstrip("/")
    if "/" in cleaned:
        cleaned = cleaned.rsplit("/", 1)[-1]
    safe = "".join(ch if ch.isalnum() or ch in "._-" else "-" for ch in cleaned)
    return safe or "model"


def snapshot(repo_id: str, destination: Path) -> Path:
    try:
        from huggingface_hub import snapshot_download
    except ImportError:  # pragma: no cover - haengt von der Umgebung ab
        raise SystemExit(
            "huggingface_hub fehlt. Bitte zuerst die Abhaengigkeiten installieren "
            "(pip install -r requirements-mt.txt)."
        )

    log(f"  Lade {repo_id} -> {destination}")
    path = snapshot_download(repo_id=repo_id, local_dir=str(destination))
    log(f"  fertig: {path}")
    return Path(path)


def download_nllb(models_dir: Path, repo_id: str = "facebook/nllb-200-3.3B") -> Path:
    log(f"[NMT] Text-zu-Text-Modell ({repo_id})")
    return snapshot(repo_id, target_dir(models_dir, repo_dir_name(repo_id)))


def download_qwen(models_dir: Path, repo_id: str = "Qwen/Qwen3-ASR-1.7B") -> Path:
    log(f"[STT] Qwen3-ASR ({repo_id})")
    return snapshot(repo_id, target_dir(models_dir, repo_dir_name(repo_id)))


def download_whisper(models_dir: Path, model: str = "large-v3-turbo") -> Path:
    destination = target_dir(models_dir, f"faster-whisper-{model}")
    log(f"[STT] faster-whisper ({model})")
    try:
        from faster_whisper.utils import download_model
    except ImportError:  # pragma: no cover - haengt von der Umgebung ab
        raise SystemExit(
            "faster-whisper fehlt. Bitte zuerst die Abhaengigkeiten installieren "
            "(pip install -r requirements.txt)."
        )
    path = download_model(model, output_dir=str(destination))
    log(f"  fertig: {path}")
    return Path(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Laedt die lokalen Modelle fuer den Uebersetzer.")
    parser.add_argument("--models-dir", default=str(DEFAULT_MODELS_DIR))
    parser.add_argument("--nllb", action="store_true", help="Text-zu-Text-Modell laden")
    parser.add_argument("--qwen", action="store_true", help="Qwen3-ASR laden")
    parser.add_argument("--whisper", action="store_true", help="faster-whisper laden")
    parser.add_argument("--all", action="store_true", help="alle Modelle laden")
    parser.add_argument(
        "--nllb-repo",
        "--mt-repo",
        dest="nllb_repo",
        default="facebook/nllb-200-3.3B",
        help="HF-Repo des Uebersetzungsmodells (NLLB, M2M-100, ...)",
    )
    parser.add_argument("--qwen-repo", default="Qwen/Qwen3-ASR-1.7B")
    parser.add_argument("--whisper-model", default="large-v3-turbo")
    args = parser.parse_args(argv)

    if not (args.all or args.nllb or args.qwen or args.whisper):
        parser.error("Bitte --all oder mindestens eines von --nllb/--qwen/--whisper angeben.")

    models_dir = Path(args.models_dir).expanduser()
    models_dir.mkdir(parents=True, exist_ok=True)
    log(f"Ziel: {models_dir}")

    if args.all or args.nllb:
        download_nllb(models_dir, args.nllb_repo)
    if args.all or args.qwen:
        download_qwen(models_dir, args.qwen_repo)
    if args.all or args.whisper:
        download_whisper(models_dir, args.whisper_model)

    log("Modelle vollstaendig.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
