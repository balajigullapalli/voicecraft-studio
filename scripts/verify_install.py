"""End-to-end check with the REAL models: generates a short voiceover per
installed engine through the same job pipeline the website uses, then checks
that the MP3 is real, playable audio (via ffprobe).

    python scripts/verify_install.py            # every installed engine
    python scripts/verify_install.py --provider kokoro

Output files are written to data/verify/ (git-ignored) so you can listen.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app import hardware  # noqa: E402
from app.config import settings  # noqa: E402
from app.jobs.manager import GenerationConfig, JobManager  # noqa: E402
from app.providers.factory import get_provider, list_providers  # noqa: E402

SCRIPT = (
    "Welcome back to the channel! Today we're looking at something surprisingly simple.\n\n"
    "In the next few minutes, you'll learn how it works, why it matters, and how to try it yourself."
)
DEFAULT_VOICE = {"kokoro": "af_heart", "qwen3": "Ryan"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", action="append")
    args = parser.parse_args()

    hw = hardware.detect()
    gpu = hw["gpu"]["name"] + f" ({hw['gpu']['vram_gb']} GB)" if hw["gpu"] else "none (CPU only)"
    print(f"Hardware: {hw['cpu_cores']} CPU cores, {hw['ram_gb']} GB RAM, GPU: {gpu}\n")

    out_dir = settings.data_dir / "verify"
    manager = JobManager(get_provider, root=out_dir)
    failed = 0
    tested = 0
    for provider in list_providers():
        if args.provider and provider.id not in args.provider:
            continue
        ok, reason = provider.is_installed()
        if not ok:
            print(f"[skip] {provider.name}: {reason}")
            continue
        tested += 1
        print(f"[....] {provider.name}: loading model and generating (first run can take a while)...")
        started = time.time()
        job = manager.submit(GenerationConfig(
            script=SCRIPT, language="en-US", provider=provider.id, voice=DEFAULT_VOICE[provider.id],
            mode="natural", output_format="mp3",
        ))
        while job.status not in {"completed", "failed", "cancelled"}:
            time.sleep(0.5)
        if job.status != "completed":
            print(f"[FAIL] {provider.name}: {job.error}")
            failed += 1
            continue
        mp3 = manager.output_path(job, "mp3")
        probe = subprocess.run(
            [shutil.which("ffprobe") or "ffprobe", "-v", "error", "-show_entries",
             "stream=codec_name,sample_rate:format=duration", "-of", "json", str(mp3)],
            capture_output=True, text=True,
        )
        info = json.loads(probe.stdout or "{}")
        codec = (info.get("streams") or [{}])[0].get("codec_name")
        duration = float(info.get("format", {}).get("duration", 0))
        if codec != "mp3" or duration < 3:
            print(f"[FAIL] {provider.name}: output is not valid audio ({codec}, {duration:.1f}s)")
            failed += 1
            continue
        elapsed = time.time() - started
        print(f"[ OK ] {provider.name}: {duration:.1f}s of speech in {elapsed:.1f}s on {getattr(provider, 'device', 'cpu')}")
        print(f"       Listen: {mp3}")
    if not tested:
        print("\nNo engine was tested. Run setup.bat to install Kokoro and/or Qwen3-TTS first.")
        return 2
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
