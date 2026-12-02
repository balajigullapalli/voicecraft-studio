"""Which model weights each engine needs, and whether they are on disk.

Weights are downloaded once by scripts/download_models.py (after you confirm)
into models/huggingface, which is git-ignored. After that, generation works
offline.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from app.config import settings


@dataclass(frozen=True)
class ModelDownload:
    provider: str
    repo_id: str
    approx_size_gb: float
    purpose: str
    required: bool = True


def downloads_for(provider: str) -> list[ModelDownload]:
    if provider == "kokoro":
        return [ModelDownload("kokoro", settings.kokoro_repo_id, 0.35, "Kokoro-82M weights and voices")]
    if provider == "qwen3":
        size = 4.5 if "1.7B" in settings.qwen_model_id else 2.5
        return [
            ModelDownload("qwen3", settings.qwen_model_id, size, "Qwen3-TTS CustomVoice model"),
            ModelDownload("qwen3", "Qwen/Qwen3-TTS-Tokenizer-12Hz", 0.7, "Qwen3-TTS speech tokenizer", required=False),
        ]
    return []


def hub_dir() -> Path:
    return settings.models_dir / "huggingface" / "hub"


def is_downloaded(repo_id: str) -> bool:
    snapshots = hub_dir() / f"models--{repo_id.replace('/', '--')}" / "snapshots"
    return snapshots.is_dir() and any(any(s.iterdir()) for s in snapshots.iterdir() if s.is_dir())


def missing_weights(provider: str) -> list[ModelDownload]:
    return [d for d in downloads_for(provider) if d.required and not is_downloaded(d.repo_id)]
