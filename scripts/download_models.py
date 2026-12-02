"""Download model weights into ./models (git-ignored), after asking you first.

Usage (setup.bat runs this for you):
    python scripts/download_models.py            # asks before each download
    python scripts/download_models.py --yes      # no questions
    python scripts/download_models.py --only kokoro
"""
from __future__ import annotations

import argparse
import importlib.util
import os
import sys
from pathlib import Path

# This script is the one place allowed to go online.
os.environ["HF_HUB_OFFLINE"] = "0"
os.environ["TRANSFORMERS_OFFLINE"] = "0"
os.environ["VOICECRAFT_OFFLINE"] = "0"

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.config import settings  # noqa: E402  (sets HF_HOME to models/huggingface)
from app.models_registry import downloads_for, is_downloaded  # noqa: E402

ENGINES = {
    "kokoro": ("Kokoro-82M", "kokoro"),
    "qwen3": ("Qwen3-TTS", "qwen_tts"),
}


def ask(question: str, default_yes: bool) -> bool:
    suffix = " [Y/n] " if default_yes else " [y/N] "
    try:
        answer = input(question + suffix).strip().lower()
    except EOFError:
        return default_yes
    return default_yes if not answer else answer in {"y", "yes"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--yes", action="store_true", help="download without asking")
    parser.add_argument("--only", choices=list(ENGINES), action="append")
    args = parser.parse_args()

    from huggingface_hub import snapshot_download

    print(f"\nModels are stored in: {settings.models_dir}\n(This folder is ignored by Git.)\n")
    failures = 0
    for engine, (label, module) in ENGINES.items():
        if args.only and engine not in args.only:
            continue
        if importlib.util.find_spec(module) is None:
            print(f"- {label}: not installed in this environment, skipping.")
            continue
        items = [d for d in downloads_for(engine) if not is_downloaded(d.repo_id)]
        if not items:
            print(f"- {label}: already downloaded.")
            continue
        total = sum(d.approx_size_gb for d in items)
        print(f"- {label} needs about {total:.1f} GB:")
        for d in items:
            print(f"    {d.repo_id}  (~{d.approx_size_gb} GB)  {d.purpose}")
        if not args.yes and not ask(f"  Download {label} now?", default_yes=True):
            print("  Skipped. You can run scripts\\download_models.bat later.")
            continue
        for d in items:
            print(f"  Downloading {d.repo_id} ...")
            try:
                snapshot_download(d.repo_id)
            except Exception as exc:  # noqa: BLE001
                level = "ERROR" if d.required else "warning (optional)"
                print(f"  {level}: could not download {d.repo_id}: {exc}")
                failures += int(d.required)
    print("\nDone." if not failures else f"\n{failures} required download(s) failed. Check your internet and try again.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
