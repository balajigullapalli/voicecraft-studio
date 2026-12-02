"""Runtime configuration, read from environment variables (see .env.example).

VoiceCraft Studio is local-first: everything runs on your own computer.
Model weights live in <repo>/models (git-ignored) via the Hugging Face cache.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_dotenv() -> None:
    """Minimal .env loader so the app needs no extra dependency for it."""
    env_file = REPO_ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def _list(name: str, default: str) -> list[str]:
    return [p.strip() for p in os.getenv(name, default).split(",") if p.strip()]


def _path(name: str, default: Path) -> Path:
    raw = os.getenv(name)
    p = Path(raw) if raw else default
    return (p if p.is_absolute() else REPO_ROOT / p).resolve()


MODELS_DIR = _path("VOICECRAFT_MODELS_DIR", REPO_ROOT / "models")
# Keep every downloaded weight inside models/ so it is easy to find and never committed.
os.environ.setdefault("HF_HOME", str(MODELS_DIR / "huggingface"))
# After setup has downloaded the weights, never touch the internet while generating.
if _bool("VOICECRAFT_OFFLINE", True):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")


@dataclass(frozen=True)
class Settings:
    enabled_providers: list[str] = field(default_factory=lambda: _list("TTS_PROVIDERS", "qwen3,kokoro"))
    default_provider: str = os.getenv("TTS_DEFAULT_PROVIDER", "kokoro")

    # Qwen3-TTS
    qwen_model_id: str = os.getenv("QWEN_MODEL_ID", "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice")
    qwen_device: str = os.getenv("QWEN_DEVICE", "auto")  # auto | cuda:0 | cpu
    qwen_dtype: str = os.getenv("QWEN_DTYPE", "bfloat16")
    qwen_attn: str = os.getenv("QWEN_ATTN_IMPLEMENTATION", "")  # e.g. flash_attention_2
    qwen_max_new_tokens: int = _int("QWEN_MAX_NEW_TOKENS", 2048)

    # Kokoro-82M
    kokoro_repo_id: str = os.getenv("KOKORO_REPO_ID", "hexgrad/Kokoro-82M")
    kokoro_device: str = os.getenv("KOKORO_DEVICE", "auto")  # auto | cuda | cpu

    # Storage & cleanup (generated audio is temporary and git-ignored)
    models_dir: Path = MODELS_DIR
    data_dir: Path = _path("VOICECRAFT_DATA_DIR", REPO_ROOT / "data")
    audio_ttl_hours: int = _int("AUDIO_TTL_HOURS", 72)
    cleanup_interval_minutes: int = _int("CLEANUP_INTERVAL_MINUTES", 30)

    # Generation defaults
    default_chunk_chars: int = _int("DEFAULT_CHUNK_CHARS", 400)
    max_chunk_retries: int = _int("MAX_CHUNK_RETRIES", 2)
    max_script_chars: int = _int("MAX_SCRIPT_CHARS", 500_000)  # practical safety cap (~8 hours of speech)
    default_mp3_bitrate: int = _int("DEFAULT_MP3_BITRATE", 192)
    ffmpeg_binary: str = os.getenv("FFMPEG_BINARY", "ffmpeg")

    # Local web server
    host: str = os.getenv("VOICECRAFT_HOST", "127.0.0.1")
    port: int = _int("VOICECRAFT_PORT", 8000)
    frontend_dist: Path = _path("FRONTEND_DIST", REPO_ROOT / "frontend" / "dist")
    cors_origins: list[str] = field(
        default_factory=lambda: _list("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    )
    preload_models: bool = _bool("PRELOAD_MODELS", False)


settings = Settings()
