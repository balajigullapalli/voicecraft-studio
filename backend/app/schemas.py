"""Request/response models (Pydantic v2)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

Emotion = Literal[
    "neutral", "excited", "calm", "serious", "curious", "inspirational",
    "emotional", "storytelling", "documentary", "conversational",
]
Intensity = Literal["subtle", "balanced", "expressive"]
NarrationStyle = Literal["natural", "youtube", "documentary", "audiobook", "explainer"]
PausePreset = Literal["short", "natural", "long"]
OutputFormat = Literal["mp3", "wav", "both"]


class Pronunciation(BaseModel):
    term: str = Field(min_length=1, max_length=100)
    say_as: str = Field(min_length=1, max_length=200)
    case_sensitive: bool = False


class VoiceSettings(BaseModel):
    language: str = Field(min_length=2, max_length=10)
    provider: str = Field(min_length=1, max_length=40)
    voice: str = Field(min_length=1, max_length=80)
    speed: float = Field(1.0, ge=0.5, le=2.0)
    emotion: Emotion = "neutral"
    intensity: Intensity = "balanced"
    narration_style: NarrationStyle = "natural"


class PrepareRequest(BaseModel):
    script: str
    language: str
    mode: Literal["original", "natural"] = "original"
    chunk_chars: int | None = Field(None, ge=80, le=2000)
    pronunciations: list[Pronunciation] = []
    skip_bracketed: bool = True


class GenerateRequest(VoiceSettings):
    script: str
    mode: Literal["original", "natural"] = "original"
    pause_preset: PausePreset = "natural"
    output_format: OutputFormat = "mp3"
    mp3_bitrate: Literal[128, 160, 192, 256, 320] = 192
    loudness_normalize: bool = True
    trim_silence: bool = True
    chunk_chars: int | None = Field(None, ge=80, le=2000)
    pronunciations: list[Pronunciation] = []
    skip_bracketed: bool = True
    seed: int | None = Field(None, ge=1, le=2**31 - 1)

    @field_validator("script")
    @classmethod
    def script_not_blank(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("Please paste a script before converting.")
        return value


class PreviewRequest(VoiceSettings):
    text: str | None = Field(None, max_length=400)


class DetectRequest(BaseModel):
    text: str


class ResumeRequest(BaseModel):
    section: int | None = Field(None, ge=0)
    new_seed: bool = False
