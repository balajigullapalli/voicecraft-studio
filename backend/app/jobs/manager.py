"""Background generation jobs.

One worker thread processes jobs in order (one model run at a time keeps GPU
memory predictable). Each section's audio is saved as soon as it is made, and
job state is written to disk, so failed or interrupted jobs can resume
without regenerating finished sections. Progress is only ever real: it is
the number of finished sections, and an ETA is shown only after at least one
section has been timed on this machine.
"""
from __future__ import annotations

import json
import queue
import random
import re
import shutil
import threading
import time
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

from app import hardware
from app.audio import processing as ap
from app.config import settings
from app.providers.base import SynthesisOptions, TTSProvider
from app.providers.languages import get_language
from app.text.prepare import prepare_script

STAGES = [
    "preparing",    # 1 Preparing script
    "splitting",    # 2 Splitting script into sections
    "generating",   # 3 Generating speech
    "processing",   # 4 Processing audio
    "combining",    # 5 Combining audio sections
    "converting",   # 6 Converting to MP3
    "finalizing",   # 7 Finalizing download
]
TERMINAL = {"completed", "failed", "cancelled"}


@dataclass
class GenerationConfig:
    script: str
    language: str
    provider: str
    voice: str
    speed: float = 1.0
    emotion: str = "neutral"
    intensity: str = "balanced"
    narration_style: str = "natural"
    mode: str = "original"
    pause_preset: str = "natural"
    output_format: str = "mp3"          # mp3 | wav | both
    mp3_bitrate: int = 192
    loudness_normalize: bool = True
    trim_silence: bool = True
    chunk_chars: int | None = None
    pronunciations: list[dict] = field(default_factory=list)
    skip_bracketed: bool = True
    seed: int | None = None


@dataclass
class Section:
    index: int
    text: str
    paragraph: int
    ends_paragraph: bool
    ends_sentence: bool
    status: str = "pending"   # pending | generating | done | failed
    attempts: int = 0
    error: str = ""
    duration: float = 0.0
    compute_seconds: float = 0.0


@dataclass
class Job:
    id: str
    config: dict
    created_at: float
    status: str = "queued"
    stage: str = "preparing"
    sections: list[Section] = field(default_factory=list)
    error: str = ""
    seed: int = 0
    started_at: float | None = None
    finished_at: float | None = None
    outputs: dict = field(default_factory=dict)       # format -> filename
    duration_seconds: float | None = None
    filename_base: str = ""
    voice_label: str = ""
    resumable: bool = False
    cancel_requested: bool = False

    # ---- derived ---------------------------------------------------------
    def progress(self) -> dict:
        total = len(self.sections)
        done = sum(1 for s in self.sections if s.status == "done")
        timed = [s for s in self.sections if s.status == "done" and s.compute_seconds > 0]
        eta = None
        if self.status == "running" and self.stage == "generating" and timed:
            per_char = sum(s.compute_seconds for s in timed) / max(1, sum(len(s.text) for s in timed))
            remaining = sum(len(s.text) for s in self.sections if s.status != "done")
            eta = round(per_char * remaining + 2 + 0.002 * total, 1)
        return {
            "sections_total": total,
            "sections_done": done,
            "percent": round(100 * done / total, 1) if total else None,
            "eta_seconds": eta,
        }

    def to_public(self) -> dict:
        cfg = {k: v for k, v in self.config.items() if k != "script"}
        return {
            "id": self.id,
            "status": self.status,
            "stage": self.stage,
            "stage_index": STAGES.index(self.stage) + 1,
            "stages_total": len(STAGES),
            "progress": self.progress(),
            "error": self.error,
            "resumable": self.resumable,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "duration_seconds": self.duration_seconds,
            "outputs": {fmt: f"{self.filename_base}.{fmt}" for fmt in self.outputs},
            "voice_label": self.voice_label,
            "seed": self.seed,
            "config": cfg,
            "sections": [
                {k: v for k, v in asdict(s).items() if k != "compute_seconds"} for s in self.sections
            ],
        }


class JobCancelled(Exception):
    pass


class JobManager:
    def __init__(self, provider_lookup, root: Path | None = None) -> None:
        self._lookup = provider_lookup
        self.root = (root or settings.data_dir) / "jobs"
        self.root.mkdir(parents=True, exist_ok=True)
        self.jobs: dict[str, Job] = {}
        self._queue: "queue.Queue[str]" = queue.Queue()
        self._lock = threading.RLock()
        self._worker: threading.Thread | None = None
        self._load_existing()

    # ---- lifecycle -------------------------------------------------------
    def start(self) -> None:
        if self._worker and self._worker.is_alive():
            return
        self._worker = threading.Thread(target=self._run_forever, name="voicecraft-worker", daemon=True)
        self._worker.start()

    def _load_existing(self) -> None:
        for meta in self.root.glob("*/job.json"):
            try:
                job = self._from_json(json.loads(meta.read_text(encoding="utf-8")))
            except Exception:  # noqa: BLE001 - skip corrupt metadata
                continue
            if job.status not in TERMINAL:
                job.status, job.resumable = "failed", True
                job.error = "VoiceCraft was closed while this voiceover was being made. You can resume it."
            self.jobs[job.id] = job

    @staticmethod
    def _from_json(data: dict) -> Job:
        sections = [Section(**s) for s in data.pop("sections", [])]
        return Job(sections=sections, **data)

    def job_dir(self, job_id: str) -> Path:
        return self.root / job_id

    def _save(self, job: Job) -> None:
        d = self.job_dir(job.id)
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / "job.json.tmp"
        tmp.write_text(json.dumps(asdict(job), ensure_ascii=False), encoding="utf-8")
        tmp.replace(d / "job.json")

    # ---- public API ------------------------------------------------------
    def submit(self, config: GenerationConfig) -> Job:
        provider: TTSProvider = self._lookup(config.provider)
        options = self._options(config, 0)
        provider.validate(options)  # fail fast with a clear message
        if not config.script.strip():
            raise ValueError("The script is empty.")
        if len(config.script) > settings.max_script_chars:
            raise ValueError(
                f"This script is very long ({len(config.script):,} characters). "
                f"The current limit is {settings.max_script_chars:,}; raise MAX_SCRIPT_CHARS in .env if needed."
            )
        seed = config.seed if config.seed is not None else random.randint(1, 2**31 - 1)
        job = Job(id=uuid.uuid4().hex[:12], config=asdict(config), created_at=time.time(), seed=seed)
        voice = next((v for v in provider.get_available_voices() if v.id == config.voice), None)
        job.voice_label = voice.name if voice else config.voice
        job.filename_base = _filename(config, voice.gender if voice else "")
        with self._lock:
            self.jobs[job.id] = job
            self._save(job)
        self._queue.put(job.id)
        self.start()
        return job

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id)

    def list(self) -> list[Job]:
        return sorted(self.jobs.values(), key=lambda j: j.created_at, reverse=True)

    def cancel(self, job_id: str) -> Job | None:
        job = self.jobs.get(job_id)
        if job and job.status not in TERMINAL:
            job.cancel_requested = True
            if job.status == "queued":
                job.status, job.finished_at = "cancelled", time.time()
            self._save(job)
        return job

    def delete(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if not job:
            return False
        if job.status not in TERMINAL:
            self.cancel(job_id)
            deadline = time.time() + 30
            while job.status == "running" and time.time() < deadline:
                time.sleep(0.2)
        with self._lock:
            self.jobs.pop(job_id, None)
        shutil.rmtree(self.job_dir(job_id), ignore_errors=True)
        return True

    def resume(self, job_id: str, regenerate_section: int | None = None, new_seed: bool = False) -> Job:
        job = self.jobs.get(job_id)
        if not job:
            raise KeyError(job_id)
        if job.status in {"queued", "running"}:
            raise ValueError("This voiceover is still being generated.")
        if regenerate_section is not None:
            if not 0 <= regenerate_section < len(job.sections):
                raise ValueError("That section does not exist.")
            sec = job.sections[regenerate_section]
            sec.status, sec.attempts, sec.error = "pending", 0, ""
            (self.job_dir(job.id) / "sections" / f"{sec.index:04d}.wav").unlink(missing_ok=True)
        if new_seed:
            job.seed = random.randint(1, 2**31 - 1)
        for sec in job.sections:
            if sec.status in {"failed", "generating"}:
                sec.status, sec.attempts, sec.error = "pending", 0, ""
        job.status, job.error, job.resumable, job.cancel_requested = "queued", "", False, False
        job.outputs, job.finished_at = {}, None
        self._save(job)
        self._queue.put(job.id)
        self.start()
        return job

    def output_path(self, job: Job, fmt: str) -> Path | None:
        name = job.outputs.get(fmt)
        return self.job_dir(job.id) / name if name else None

    def section_path(self, job: Job, index: int) -> Path:
        return self.job_dir(job.id) / "sections" / f"{index:04d}.wav"

    def cleanup(self, max_age_hours: int) -> int:
        cutoff = time.time() - max_age_hours * 3600
        removed = 0
        for job in list(self.jobs.values()):
            if job.status in TERMINAL and (job.finished_at or job.created_at) < cutoff:
                self.delete(job.id)
                removed += 1
        return removed

    # ---- worker ------------------------------------------------------------
    def _run_forever(self) -> None:
        while True:
            job_id = self._queue.get()
            job = self.jobs.get(job_id)
            if not job or job.status != "queued":
                continue
            try:
                self._process(job)
            except JobCancelled:
                job.status, job.error = "cancelled", ""
                job.resumable = any(s.status != "done" for s in job.sections)
            except Exception as exc:  # noqa: BLE001 - every failure must reach the user
                job.status, job.error = "failed", _friendly(exc)
                job.resumable = bool(job.sections)
            finally:
                job.finished_at = time.time()
                self._save(job)

    def _check_cancel(self, job: Job) -> None:
        if job.cancel_requested:
            raise JobCancelled()

    def _set_stage(self, job: Job, stage: str) -> None:
        job.stage = stage
        self._save(job)

    @staticmethod
    def _options(config: GenerationConfig, seed: int) -> SynthesisOptions:
        return SynthesisOptions(
            language=config.language, voice=config.voice, speed=config.speed, emotion=config.emotion,
            intensity=config.intensity, narration_style=config.narration_style, seed=seed,
        )

    def _process(self, job: Job) -> None:
        config = GenerationConfig(**job.config)
        provider: TTSProvider = self._lookup(config.provider)
        job.status, job.started_at, job.error = "running", job.started_at or time.time(), ""
        sec_dir = self.job_dir(job.id) / "sections"
        sec_dir.mkdir(parents=True, exist_ok=True)

        if not job.sections:
            self._set_stage(job, "preparing")
            max_chars = config.chunk_chars or min(settings.default_chunk_chars, provider.get_capabilities().max_chunk_chars)
            prepared = prepare_script(
                config.script, config.language, config.mode, max_chars, config.pronunciations, config.skip_bracketed
            )
            self._set_stage(job, "splitting")
            if not prepared.chunks:
                raise ValueError("There is nothing to read aloud after preparing the script.")
            job.sections = [
                Section(c.index, c.text, c.paragraph, c.ends_paragraph, c.ends_sentence) for c in prepared.chunks
            ]
            self._save(job)

        self._set_stage(job, "generating")
        provider.ensure_loaded()
        options = self._options(config, job.seed)
        sample_rate = provider.get_capabilities().sample_rate
        for sec in job.sections:
            self._check_cancel(job)
            path = sec_dir / f"{sec.index:04d}.wav"
            if sec.status == "done" and path.exists():
                continue
            sec.status = "generating"
            self._save(job)
            while True:
                sec.attempts += 1
                started = time.perf_counter()
                try:
                    audio, sr = provider.generate_speech(sec.text, options)
                    break
                except Exception as exc:  # noqa: BLE001
                    if sec.attempts > settings.max_chunk_retries:
                        sec.status, sec.error = "failed", _friendly(exc)
                        self._save(job)
                        raise RuntimeError(
                            f"Section {sec.index + 1} failed after {sec.attempts} attempts: {sec.error}"
                        ) from exc
                    self._check_cancel(job)
            elapsed = time.perf_counter() - started
            cleaned = ap.clean_section(audio, sr, trim=config.trim_silence)
            if sr != sample_rate:
                cleaned = ap.resample_linear(cleaned, sr, sample_rate)
            ap.write_wav(path, cleaned, sample_rate)
            sec.status, sec.error = "done", ""
            sec.duration = round(cleaned.size / sample_rate, 2)
            sec.compute_seconds = round(elapsed, 3)
            hardware.record_speed(provider.id, cleaned.size / sample_rate, elapsed)
            self._save(job)

        self._check_cancel(job)
        self._set_stage(job, "processing")
        pieces = []
        for sec in job.sections:
            audio, sr = ap.read_wav(sec_dir / f"{sec.index:04d}.wav")
            if sr != sample_rate:
                audio = ap.resample_linear(audio, sr, sample_rate)
            pieces.append((audio, ap.pause_after(sec.ends_sentence, sec.ends_paragraph, config.pause_preset)))

        self._set_stage(job, "combining")
        master = ap.assemble(pieces, sample_rate)
        master_path = self.job_dir(job.id) / "master.wav"
        ap.write_wav(master_path, master, sample_rate)

        self._check_cancel(job)
        self._set_stage(job, "converting")
        formats = ["mp3", "wav"] if config.output_format == "both" else [config.output_format]
        outputs = {}
        for fmt in formats:
            dst = self.job_dir(job.id) / f"{job.filename_base}.{fmt}"
            ap.export_audio(
                master_path, dst, fmt, config.mp3_bitrate, 44100, config.loudness_normalize,
                ffmpeg_binary=settings.ffmpeg_binary,
            )
            outputs[fmt] = dst.name

        self._set_stage(job, "finalizing")
        job.outputs = outputs
        job.duration_seconds = round(master.size / sample_rate, 2)
        job.status, job.resumable = "completed", False


def _friendly(exc: Exception) -> str:
    text = str(exc) or type(exc).__name__
    if "out of memory" in text.lower() or "CUDA out of memory" in text:
        return "The graphics card ran out of memory. Try a smaller section size in Advanced Settings, or use Kokoro."
    return text[:500]


def _slug(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")


def _filename(config: GenerationConfig, gender: str) -> str:
    lang = get_language(config.language)
    lang_name = _slug(lang.name.replace("(", "").replace(")", "")) if lang else _slug(config.language)
    parts = ["YouTube_Voiceover", lang_name]
    if gender:
        parts.append(gender.capitalize())
    parts.append(datetime.now().strftime("%Y-%m-%d_%H%M%S"))
    return "_".join(parts)

