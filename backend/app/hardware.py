"""Detect local hardware and give honest generation-speed expectations.

Estimates start from rough published/community figures and are replaced by
real measurements as soon as this computer has generated audio.
"""
from __future__ import annotations

import importlib.util
import os
import platform
import threading
from functools import lru_cache

# Real-time factor = seconds of audio produced per second of compute.
# Conservative starting guesses; replaced by measurements (see record_speed).
BASELINE_RTF = {
    ("kokoro", "cuda"): 30.0,
    ("kokoro", "cpu"): 3.0,
    ("qwen3", "cuda"): 1.5,
    ("qwen3", "cpu"): 0.08,
}

_measured: dict[str, tuple[float, float]] = {}  # provider -> (audio_seconds, compute_seconds)
_lock = threading.Lock()


def record_speed(provider: str, audio_seconds: float, compute_seconds: float) -> None:
    if audio_seconds <= 0 or compute_seconds <= 0:
        return
    with _lock:
        a, c = _measured.get(provider, (0.0, 0.0))
        _measured[provider] = (a + audio_seconds, c + compute_seconds)


def measured_rtf(provider: str) -> float | None:
    with _lock:
        a, c = _measured.get(provider, (0.0, 0.0))
    return a / c if c > 0 and a > 5 else None


@lru_cache(maxsize=1)
def detect() -> dict:
    info = {
        "os": f"{platform.system()} {platform.release()}",
        "cpu": platform.processor() or platform.machine(),
        "cpu_cores": os.cpu_count() or 1,
        "ram_gb": _ram_gb(),
        "torch_installed": importlib.util.find_spec("torch") is not None,
        "gpu": None,
        "cuda": False,
    }
    if info["torch_installed"]:
        try:
            import torch

            if torch.cuda.is_available():
                props = torch.cuda.get_device_properties(0)
                info["cuda"] = True
                info["gpu"] = {"name": props.name, "vram_gb": round(props.total_memory / 1024**3, 1)}
        except Exception:  # noqa: BLE001
            pass
    return info


def _ram_gb() -> float | None:
    try:
        import psutil

        return round(psutil.virtual_memory().total / 1024**3, 1)
    except Exception:  # noqa: BLE001
        try:
            return round(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1024**3, 1)
        except (ValueError, OSError, AttributeError):
            return None


def resolve_device(requested: str) -> str:
    """'auto' -> 'cuda:0' when a CUDA GPU is present, otherwise 'cpu'."""
    if requested and requested != "auto":
        return requested
    return "cuda:0" if detect()["cuda"] else "cpu"


def speed_report(provider: str, device: str) -> dict:
    kind = "cuda" if device.startswith("cuda") else "cpu"
    measured = measured_rtf(provider)
    rtf = measured or BASELINE_RTF.get((provider, kind), 1.0)
    minutes_per_10 = 10 / rtf  # minutes of compute for 10 minutes of narration
    if rtf >= 5:
        label = "Fast"
    elif rtf >= 1:
        label = "Real-time or faster"
    elif rtf >= 0.3:
        label = "Slower than real-time"
    else:
        label = "Very slow on this hardware"
    return {
        "device": kind,
        "realtime_factor": round(rtf, 2),
        "measured": measured is not None,
        "label": label,
        "minutes_for_10_min_audio": round(minutes_per_10, 1),
    }
