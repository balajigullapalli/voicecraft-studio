"""Common interface every TTS engine implements.

The frontend never knows engine-specific details: it renders whatever the
provider's `capabilities` and `voices` say. To add an engine, subclass
`TTSProvider`, describe it honestly, and register it in `factory.py`.
"""
from __future__ import annotations

import threading
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from enum import Enum

import numpy as np


class ModelStatus(str, Enum):
    NOT_INSTALLED = "not_installed"   # Python package / hardware missing
    NOT_LOADED = "not_loaded"         # installed, loads on first use
    LOADING = "loading"
    READY = "ready"
    ERROR = "error"


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    gender: str                 # "female" | "male"
    language: str               # native/primary language code
    accent: str
    personality: str            # one of the studio personality labels
    description: str
    quality: str | None = None  # engine-reported quality grade, if any
    languages: tuple[str, ...] = ()  # every language this voice may speak

    def to_dict(self) -> dict:
        data = asdict(self)
        data["languages"] = list(self.languages) or [self.language]
        return data


@dataclass(frozen=True)
class Capabilities:
    speed: bool = False
    speed_method: str = ""          # "native" | "instruction"
    pitch: bool = False
    emotion: bool = False
    intensity: bool = False
    narration_style: bool = False
    auto_language: bool = False
    voice_cloning: bool = False
    max_chunk_chars: int = 400
    sample_rate: int = 24000
    requires_gpu: bool = False


@dataclass
class SynthesisOptions:
    """Settings that stay identical for every chunk of one job."""
    language: str
    voice: str
    speed: float = 1.0
    emotion: str = "neutral"
    intensity: str = "balanced"
    narration_style: str = "natural"
    seed: int = 1234
    extra: dict = field(default_factory=dict)


class ProviderUnavailable(RuntimeError):
    """Raised when an engine cannot run here (missing package, GPU, weights)."""


class TTSProvider(ABC):
    id: str = ""
    name: str = ""
    description: str = ""
    license: str = ""
    homepage: str = ""

    def __init__(self) -> None:
        self._status = ModelStatus.NOT_LOADED
        self._status_detail = ""
        self._lock = threading.Lock()
        self._infer_lock = threading.Lock()

    # ---- description -------------------------------------------------
    @abstractmethod
    def get_capabilities(self) -> Capabilities: ...

    @abstractmethod
    def get_supported_languages(self) -> list[str]:
        """Language codes this engine is verified to speak."""

    @abstractmethod
    def get_available_voices(self, language: str | None = None) -> list[Voice]: ...

    def preview_text(self, language: str) -> str:
        from app.text.samples import PREVIEW_SENTENCES

        return PREVIEW_SENTENCES.get(language, PREVIEW_SENTENCES["en-US"])

    # ---- runtime -----------------------------------------------------
    @abstractmethod
    def is_installed(self) -> tuple[bool, str]:
        """(installed, reason) – cheap check, must not load the model."""

    @abstractmethod
    def _load(self) -> None:
        """Load model weights. Called once, under a lock."""

    @abstractmethod
    def _synthesize(self, text: str, options: SynthesisOptions) -> tuple[np.ndarray, int]:
        """Return mono float32 audio in [-1, 1] and its sample rate."""

    def ensure_loaded(self) -> None:
        if self._status == ModelStatus.READY:
            return
        ok, reason = self.is_installed()
        if not ok:
            self._status, self._status_detail = ModelStatus.NOT_INSTALLED, reason
            raise ProviderUnavailable(reason)
        with self._lock:
            if self._status == ModelStatus.READY:
                return
            self._status, self._status_detail = ModelStatus.LOADING, ""
            try:
                self._load()
            except ProviderUnavailable as exc:
                self._status, self._status_detail = ModelStatus.ERROR, str(exc)
                raise
            except Exception as exc:  # noqa: BLE001 - surface any load failure clearly
                self._status, self._status_detail = ModelStatus.ERROR, f"{type(exc).__name__}: {exc}"
                raise ProviderUnavailable(f"Could not load {self.name}: {exc}") from exc
            self._status, self._status_detail = ModelStatus.READY, ""

    def generate_speech(self, text: str, options: SynthesisOptions) -> tuple[np.ndarray, int]:
        self.validate(options)
        self.ensure_loaded()
        with self._infer_lock:  # one inference at a time per model (previews + jobs share it)
            audio, sr = self._synthesize(text, options)
        audio = np.asarray(audio, dtype=np.float32).reshape(-1)
        if audio.size == 0 or not np.isfinite(audio).all():
            raise RuntimeError("The engine returned empty or invalid audio for this section.")
        return audio, sr

    def generate_preview(self, options: SynthesisOptions, text: str | None = None) -> tuple[np.ndarray, int]:
        return self.generate_speech(text or self.preview_text(options.language), options)

    def get_generation_status(self) -> dict:
        if self._status in (ModelStatus.NOT_LOADED, ModelStatus.NOT_INSTALLED):
            ok, reason = self.is_installed()
            if not ok:
                self._status, self._status_detail = ModelStatus.NOT_INSTALLED, reason
            elif self._status == ModelStatus.NOT_INSTALLED:
                self._status, self._status_detail = ModelStatus.NOT_LOADED, ""
        return {"status": self._status.value, "detail": self._status_detail}

    # ---- validation --------------------------------------------------
    def validate(self, options: SynthesisOptions) -> None:
        if options.language not in self.get_supported_languages():
            raise ValueError(f"{self.name} does not support the language '{options.language}'.")
        voices = {v.id: v for v in self.get_available_voices()}
        voice = voices.get(options.voice)
        if voice is None:
            raise ValueError(f"Voice '{options.voice}' is not available in {self.name}.")
        allowed = voice.languages or (voice.language,)
        if options.language not in allowed:
            raise ValueError(f"The voice '{voice.name}' cannot speak '{options.language}' in {self.name}.")

    def describe(self) -> dict:
        ok, reason = self.is_installed()
        caps = self.get_capabilities()
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "license": self.license,
            "homepage": self.homepage,
            "installed": ok,
            "install_hint": "" if ok else reason,
            "capabilities": asdict(caps),
            "languages": self.get_supported_languages(),
            **self.get_generation_status(),
        }
