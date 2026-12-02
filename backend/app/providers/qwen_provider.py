"""Qwen3-TTS provider (Apache-2.0, https://github.com/QwenLM/Qwen3-TTS).

Uses the CustomVoice models with the 9 official preset speakers.
* 1.7B-CustomVoice: supports natural-language style instructions, which
  VoiceCraft uses for emotion, intensity, narration style and pace.
* 0.6B-CustomVoice: no instruction control, so those controls are hidden.

Runs on an NVIDIA GPU when one is available; falls back to CPU, which works
but is very slow (see docs/HARDWARE.md).
"""
from __future__ import annotations

import importlib.util

import numpy as np

from app.config import settings
from app.hardware import resolve_device
from app.models_registry import missing_weights
from app.providers.base import Capabilities, ProviderUnavailable, SynthesisOptions, TTSProvider, Voice

# Our language code -> the exact language string the model expects.
LANGUAGE_NAMES = {
    "en-US": "English",
    "zh-CN": "Chinese",
    "ja-JP": "Japanese",
    "ko-KR": "Korean",
    "de-DE": "German",
    "fr-FR": "French",
    "ru-RU": "Russian",
    "pt": "Portuguese",
    "es": "Spanish",
    "it-IT": "Italian",
}
ALL = tuple(LANGUAGE_NAMES)


def _v(id, gender, lang, accent, personality, description):
    # Every official speaker may speak every supported language;
    # the model card recommends the speaker's native language for best quality.
    return Voice(id, id.replace("_", " "), gender, lang, accent, personality, description, None, ALL)


VOICES: list[Voice] = [
    _v("Ryan", "male", "en-US", "English", "Energetic presenter", "Dynamic male voice with strong rhythm (official description)."),
    _v("Aiden", "male", "en-US", "American", "Friendly storyteller", "Sunny American male with a clear midrange (official description)."),
    _v("Vivian", "female", "zh-CN", "Mandarin", "Bright and cheerful female voice", "Bright, slightly edgy young female voice."),
    _v("Serena", "female", "zh-CN", "Mandarin", "Soft female narrator", "Warm, gentle young female voice."),
    _v("Uncle_Fu", "male", "zh-CN", "Mandarin", "Mature professional voice", "Seasoned male voice with a low, mellow tone."),
    _v("Dylan", "male", "zh-CN", "Beijing", "Conversational voice", "Youthful Beijing male, clear and natural."),
    _v("Eric", "male", "zh-CN", "Chengdu (Sichuan)", "Conversational voice", "Lively Chengdu male, slightly husky."),
    _v("Ono_Anna", "female", "ja-JP", "Japanese", "Bright and cheerful female voice", "Playful, light and nimble female voice."),
    _v("Sohee", "female", "ko-KR", "Korean", "Emotional storyteller", "Warm female voice with rich emotion."),
]

EMOTION_PHRASES = {
    "neutral": "in a neutral, natural tone",
    "excited": "with genuine excitement and energy",
    "calm": "in a calm, relaxed and soothing way",
    "serious": "in a serious, focused tone",
    "curious": "with a curious, inquisitive tone",
    "inspirational": "in an uplifting, inspirational tone",
    "emotional": "with heartfelt emotion",
    "storytelling": "like an engaging storyteller",
    "documentary": "like a documentary narrator",
    "conversational": "in a relaxed, conversational way, as if talking to a friend",
}
INTENSITY_PHRASES = {
    "subtle": "Keep the expression subtle and understated.",
    "balanced": "Keep the expression balanced and natural.",
    "expressive": "Be clearly expressive, with lively intonation.",
}
STYLE_PHRASES = {
    "natural": "a natural human narrator",
    "youtube": "a professional YouTube narrator",
    "documentary": "a documentary voice-over artist",
    "audiobook": "an audiobook narrator",
    "explainer": "a clear educational explainer",
}


def speed_phrase(speed: float) -> str:
    if speed <= 0.8:
        return "Speak very slowly."
    if speed < 0.95:
        return "Speak a little slowly."
    if speed <= 1.05:
        return "Speak at a natural pace."
    if speed <= 1.15:
        return "Speak slightly faster than normal."
    return "Speak at a fast pace."


def build_instruction(options: SynthesisOptions) -> str:
    """One instruction, reused for every chunk so delivery stays consistent."""
    style = STYLE_PHRASES.get(options.narration_style, STYLE_PHRASES["natural"])
    emotion = EMOTION_PHRASES.get(options.emotion, EMOTION_PHRASES["neutral"])
    intensity = INTENSITY_PHRASES.get(options.intensity, INTENSITY_PHRASES["balanced"])
    return f"Read this as {style}, {emotion}. {intensity} {speed_phrase(options.speed)}"


class QwenTTSProvider(TTSProvider):
    id = "qwen3"
    name = "Qwen3-TTS"
    description = "Highly natural, expressive multilingual model with style instructions. Best with an NVIDIA GPU."
    license = "Apache-2.0"
    homepage = "https://github.com/QwenLM/Qwen3-TTS"

    def __init__(self) -> None:
        super().__init__()
        self._model = None
        self._speaker_map: dict[str, str] = {}

    @property
    def supports_instruct(self) -> bool:
        mid = settings.qwen_model_id
        return "1.7B" in mid and ("CustomVoice" in mid or "VoiceDesign" in mid)

    def get_capabilities(self) -> Capabilities:
        instr = self.supports_instruct
        return Capabilities(
            speed=instr,
            speed_method="instruction" if instr else "",
            emotion=instr,
            intensity=instr,
            narration_style=instr,
            auto_language=True,
            max_chunk_chars=500,
            sample_rate=24000,
            requires_gpu=True,
        )

    def get_supported_languages(self) -> list[str]:
        return list(LANGUAGE_NAMES)

    def get_available_voices(self, language: str | None = None) -> list[Voice]:
        if language is None:
            return list(VOICES)
        # Native speakers first, then the rest (all can speak every language).
        native = [v for v in VOICES if v.language == language]
        return native + [v for v in VOICES if v not in native]

    @property
    def device(self) -> str:
        return resolve_device(settings.qwen_device)

    def is_installed(self) -> tuple[bool, str]:
        if importlib.util.find_spec("qwen_tts") is None or importlib.util.find_spec("torch") is None:
            return False, "Qwen3-TTS is not installed. Run setup.bat and choose to install Qwen3-TTS."
        missing = missing_weights(self.id)
        if missing:
            return False, "Qwen3-TTS model files are not downloaded yet. Run setup.bat (or scripts\\download_models.bat)."
        if self.device.startswith("cuda"):
            import torch

            if not torch.cuda.is_available():
                return False, "Qwen3-TTS is set to use a GPU (QWEN_DEVICE), but no CUDA GPU was found. Set QWEN_DEVICE=auto."
        return True, ""

    def _load(self) -> None:
        import torch
        from qwen_tts import Qwen3TTSModel

        dtype = getattr(torch, settings.qwen_dtype, torch.bfloat16)
        if self.device == "cpu":
            dtype = torch.float32  # bfloat16 is slow or unsupported on most CPUs
        kwargs = {"device_map": self.device, "dtype": dtype}
        if settings.qwen_attn:
            kwargs["attn_implementation"] = settings.qwen_attn
        self._model = Qwen3TTSModel.from_pretrained(settings.qwen_model_id, **kwargs)
        try:
            speakers = self._model.get_supported_speakers() or []
        except Exception:  # noqa: BLE001 - older builds may not expose it
            speakers = []
        self._speaker_map = {s.lower(): s for s in speakers}
        missing = [v.id for v in VOICES if self._speaker_map and v.id.lower() not in self._speaker_map]
        if missing and len(missing) == len(VOICES):
            raise ProviderUnavailable(
                f"The loaded model ({settings.qwen_model_id}) has no preset speakers. Use a CustomVoice model."
            )

    def _synthesize(self, text: str, options: SynthesisOptions) -> tuple[np.ndarray, int]:
        import torch

        torch.manual_seed(options.seed)  # same seed for every chunk -> consistent voice
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(options.seed)
        speaker = self._speaker_map.get(options.voice.lower(), options.voice)
        kwargs = {
            "text": text,
            "language": LANGUAGE_NAMES[options.language],
            "speaker": speaker,
            "max_new_tokens": settings.qwen_max_new_tokens,
        }
        if self.supports_instruct:
            kwargs["instruct"] = build_instruction(options)
        with torch.inference_mode():
            wavs, sr = self._model.generate_custom_voice(**kwargs)
        audio = wavs[0]
        if hasattr(audio, "detach"):
            audio = audio.detach().float().cpu().numpy()
        return np.asarray(audio, dtype=np.float32), int(sr)
