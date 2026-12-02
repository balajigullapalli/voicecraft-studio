"""Shared test fixtures.

`ToneProvider` is a TEST DOUBLE only: it lets the job/audio pipeline be tested
on machines without model weights. It is never registered by the application.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.providers.base import Capabilities, SynthesisOptions, TTSProvider, Voice  # noqa: E402


class ToneProvider(TTSProvider):
    id = "test-tone"
    name = "Test tone"
    SR = 24000

    def __init__(self, fail_on: set[int] | None = None, fail_times: int = 99) -> None:
        super().__init__()
        self.calls: list[str] = []
        self.fail_on = fail_on or set()
        self.fail_times = fail_times
        self._failures: dict[str, int] = {}

    def get_capabilities(self) -> Capabilities:
        return Capabilities(speed=True, speed_method="native", max_chunk_chars=200, sample_rate=self.SR)

    def get_supported_languages(self) -> list[str]:
        return ["en-US", "hi-IN"]

    def get_available_voices(self, language=None):
        return [
            Voice("tone_f", "Tone F", "female", "en-US", "Test", "Warm and natural", "test", None, ("en-US", "hi-IN")),
        ]

    def is_installed(self):
        return True, ""

    def _load(self):
        pass

    def _synthesize(self, text: str, options: SynthesisOptions):
        self.calls.append(text)
        index = len(self.calls) - 1
        if any(marker in text for marker in [f"FAIL{i}" for i in self.fail_on]):
            count = self._failures.get(text, 0)
            if count < self.fail_times:
                self._failures[text] = count + 1
                raise RuntimeError("simulated engine error")
        seconds = 0.05 * len(text.split()) / options.speed
        t = np.arange(int(self.SR * seconds)) / self.SR
        tone = 0.3 * np.sin(2 * np.pi * (220 + 20 * (index % 5)) * t)
        pad = np.zeros(int(self.SR * 0.3))  # leading/trailing silence to exercise trimming
        return np.concatenate([pad, tone, pad]).astype(np.float32), self.SR


@pytest.fixture
def tone_provider():
    return ToneProvider()
