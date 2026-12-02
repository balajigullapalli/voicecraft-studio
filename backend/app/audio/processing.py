"""Audio clean-up, assembly and export.

Processing is deliberately gentle: trim long silences at section edges,
add tiny fades so joins never click, insert controlled pauses, then let
FFmpeg do (optional) EBU R128 loudness normalisation and final encoding.
No compression, EQ or pitch tricks that would make a voice sound artificial.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

PAUSES = {  # seconds: (inside a sentence, between sentences, between paragraphs)
    "short": (0.06, 0.12, 0.45),
    "natural": (0.08, 0.25, 0.75),
    "long": (0.10, 0.40, 1.20),
}


class AudioError(RuntimeError):
    pass


def trim_silence(audio: np.ndarray, sr: int, threshold_db: float = -48.0, keep_ms: int = 60) -> np.ndarray:
    if audio.size == 0:
        return audio
    threshold = 10 ** (threshold_db / 20)
    window = max(1, int(sr * 0.01))
    padded = np.pad(np.abs(audio), (0, (-audio.size) % window))
    frames = padded.reshape(-1, window).max(axis=1)
    loud = np.nonzero(frames > threshold)[0]
    if loud.size == 0:
        return audio[:0]
    keep = int(sr * keep_ms / 1000)
    start = max(0, loud[0] * window - keep)
    end = min(audio.size, (loud[-1] + 1) * window + keep)
    return audio[start:end]


def fade_edges(audio: np.ndarray, sr: int, ms: float = 8.0) -> np.ndarray:
    n = min(int(sr * ms / 1000), audio.size // 2)
    if n <= 0:
        return audio
    out = audio.copy()
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def clean_section(audio: np.ndarray, sr: int, trim: bool = True) -> np.ndarray:
    audio = np.asarray(audio, dtype=np.float32)
    if trim:
        audio = trim_silence(audio, sr)
    return fade_edges(audio, sr)


def pause_after(ends_sentence: bool, ends_paragraph: bool, preset: str) -> float:
    inside, sentence, paragraph = PAUSES.get(preset, PAUSES["natural"])
    if ends_paragraph:
        return paragraph
    return sentence if ends_sentence else inside


def assemble(sections: list[tuple[np.ndarray, float]], sr: int) -> np.ndarray:
    """Join cleaned sections in order, each followed by its pause (last pause dropped)."""
    parts: list[np.ndarray] = []
    lead = np.zeros(int(sr * 0.15), dtype=np.float32)
    parts.append(lead)
    for i, (audio, pause) in enumerate(sections):
        parts.append(audio.astype(np.float32))
        if i < len(sections) - 1:
            parts.append(np.zeros(int(sr * pause), dtype=np.float32))
    parts.append(np.zeros(int(sr * 0.3), dtype=np.float32))
    out = np.concatenate(parts) if parts else np.zeros(0, dtype=np.float32)
    peak = float(np.max(np.abs(out))) if out.size else 0.0
    if peak > 0.98:  # avoid clipping without touching quiet audio
        out *= 0.98 / peak
    return out


def resample_linear(audio: np.ndarray, src: int, dst: int) -> np.ndarray:
    """Used only if two sections come back at different sample rates."""
    if src == dst or audio.size == 0:
        return audio
    n = int(round(audio.size * dst / src))
    return np.interp(np.linspace(0, audio.size - 1, n), np.arange(audio.size), audio).astype(np.float32)


def write_wav(path: Path, audio: np.ndarray, sr: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(audio, -1.0, 1.0)
    pcm = (pcm * 32767.0).round().astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def read_wav(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as wf:
        sr = wf.getframerate()
        data = np.frombuffer(wf.readframes(wf.getnframes()), dtype="<i2")
    return data.astype(np.float32) / 32767.0, sr


def ffmpeg_path(binary: str = "ffmpeg") -> str:
    found = shutil.which(binary) or (binary if Path(binary).exists() else None)
    if not found:
        raise AudioError("FFmpeg was not found. Run setup.bat again, or install FFmpeg and add it to PATH.")
    return found


def _run(cmd: list[str]) -> subprocess.CompletedProcess:
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise AudioError(f"FFmpeg failed: {proc.stderr.strip()[-600:]}")
    return proc


def measure_loudness(src: Path, ffmpeg: str, target_i: float, target_tp: float, target_lra: float) -> dict | None:
    proc = _run([
        ffmpeg, "-hide_banner", "-nostats", "-i", str(src),
        "-af", f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json",
        "-f", "null", "-",
    ])
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", proc.stderr, re.S)
    if not match:
        return None
    data = json.loads(match.group(0))
    if data.get("input_i") in (None, "-inf"):
        return None
    return data


def export_audio(
    src_wav: Path,
    dst: Path,
    fmt: str = "mp3",
    bitrate_kbps: int = 192,
    sample_rate: int = 44100,
    loudness_normalize: bool = True,
    target_lufs: float = -16.0,
    ffmpeg_binary: str = "ffmpeg",
) -> Path:
    """Encode the master WAV to MP3 or WAV with FFmpeg (two-pass loudnorm when enabled)."""
    ffmpeg = ffmpeg_path(ffmpeg_binary)
    filters: list[str] = []
    if loudness_normalize:
        tp, lra = -1.5, 11.0
        m = measure_loudness(src_wav, ffmpeg, target_lufs, tp, lra)
        if m:
            filters.append(
                f"loudnorm=I={target_lufs}:TP={tp}:LRA={lra}:measured_I={m['input_i']}:measured_TP={m['input_tp']}"
                f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}"
                ":linear=true:print_format=none"
            )
    filters.append(f"aresample={sample_rate}:filter_size=64:phase_shift=10:cutoff=0.95")
    cmd = [ffmpeg, "-hide_banner", "-nostats", "-y", "-i", str(src_wav), "-af", ",".join(filters), "-ac", "1"]
    if fmt == "mp3":
        cmd += ["-c:a", "libmp3lame", "-b:a", f"{int(bitrate_kbps)}k", "-id3v2_version", "3",
                "-metadata", "encoded_by=VoiceCraft Studio"]
    elif fmt == "wav":
        cmd += ["-c:a", "pcm_s16le"]
    else:
        raise AudioError(f"Unsupported output format '{fmt}'.")
    dst.parent.mkdir(parents=True, exist_ok=True)
    _run(cmd + [str(dst)])
    if not dst.exists() or dst.stat().st_size < 1000:
        raise AudioError("FFmpeg produced an empty file.")
    return dst


def probe_duration(path: Path, ffmpeg_binary: str = "ffmpeg") -> float | None:
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return None
    proc = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True,
    )
    try:
        return float(proc.stdout.strip())
    except ValueError:
        return None
