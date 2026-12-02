"""Kokoro-82M provider (Apache-2.0, https://huggingface.co/hexgrad/Kokoro-82M).

Runs on CPU or GPU via the official `kokoro` package (KPipeline).
Languages and voices below follow the model's VOICES.md. Non-English
languages need the `espeak-ng` system package; Japanese and Mandarin also
need `misaki[ja]` / `misaki[zh]`.
"""
from __future__ import annotations

import importlib.util
import shutil

import numpy as np

from app.config import settings
from app.hardware import resolve_device
from app.models_registry import missing_weights
from app.providers.base import Capabilities, ProviderUnavailable, SynthesisOptions, TTSProvider, Voice

# Our language code -> Kokoro lang_code
LANG_CODES = {
    "en-US": "a",
    "en-GB": "b",
    "es": "e",
    "fr-FR": "f",
    "hi-IN": "h",
    "it-IT": "i",
    "ja-JP": "j",
    "pt": "p",
    "zh-CN": "z",
}
NEEDS_ESPEAK = {"es", "fr-FR", "hi-IN", "it-IT", "pt"}
EXTRA_PACKAGES = {"ja-JP": ("pyopenjtalk", "misaki[ja]"), "zh-CN": ("jieba", "misaki[zh]")}


def _v(id, name, gender, lang, accent, personality, description, quality=None):
    return Voice(id, name, gender, lang, accent, personality, description, quality, (lang,))


# Personality labels and descriptions are VoiceCraft's own studio notes.
# Grades come from Kokoro's VOICES.md (training-data quality estimate).
# Voices graded below D are left out so the library stays usable.
VOICES: list[Voice] = [
    _v("af_heart", "Heart", "female", "en-US", "American", "Warm and natural", "Kokoro's top-rated voice: warm, clear and relaxed.", "A"),
    _v("af_bella", "Bella", "female", "en-US", "American", "Bright and cheerful female voice", "Lively and upbeat; great for vlogs and intros.", "A-"),
    _v("af_nicole", "Nicole", "female", "en-US", "American", "Soft female narrator", "Soft, close and intimate delivery.", "B-"),
    _v("af_kore", "Kore", "female", "en-US", "American", "Professional narrator", "Even, composed and easy to follow.", "C+"),
    _v("af_aoede", "Aoede", "female", "en-US", "American", "Calm and relaxing", "Gentle pacing for calm explainers.", "C+"),
    _v("af_sarah", "Sarah", "female", "en-US", "American", "Conversational voice", "Casual, talking-to-a-friend tone.", "C+"),
    _v("af_alloy", "Alloy", "female", "en-US", "American", "Friendly storyteller", "Friendly and neutral.", "C"),
    _v("af_nova", "Nova", "female", "en-US", "American", "Energetic presenter", "Crisp and forward.", "C"),
    _v("am_fenrir", "Fenrir", "male", "en-US", "American", "Deep cinematic male", "Strong, deep and dramatic.", "C+"),
    _v("am_michael", "Michael", "male", "en-US", "American", "Professional narrator", "Steady, trustworthy narrator.", "C+"),
    _v("am_puck", "Puck", "male", "en-US", "American", "Energetic presenter", "Playful and energetic.", "C+"),
    _v("am_onyx", "Onyx", "male", "en-US", "American", "Documentary narrator", "Low and measured.", "D"),
    _v("am_echo", "Echo", "male", "en-US", "American", "Conversational voice", "Plain, conversational.", "D"),
    _v("am_eric", "Eric", "male", "en-US", "American", "Mature professional voice", "Mature and businesslike.", "D"),
    _v("am_liam", "Liam", "male", "en-US", "American", "Friendly storyteller", "Young and friendly.", "D"),
    _v("bf_emma", "Emma", "female", "en-GB", "British", "Professional narrator", "Polished British narrator.", "B-"),
    _v("bf_isabella", "Isabella", "female", "en-GB", "British", "Warm and natural", "Warm British voice.", "C"),
    _v("bf_alice", "Alice", "female", "en-GB", "British", "Soft female narrator", "Soft British voice.", "D"),
    _v("bf_lily", "Lily", "female", "en-GB", "British", "Bright and cheerful female voice", "Light and bright.", "D"),
    _v("bm_george", "George", "male", "en-GB", "British", "Documentary narrator", "Classic British documentary tone.", "C"),
    _v("bm_fable", "Fable", "male", "en-GB", "British", "Friendly storyteller", "Storybook British voice.", "C"),
    _v("bm_lewis", "Lewis", "male", "en-GB", "British", "Deep cinematic male", "Deeper British voice.", "D+"),
    _v("bm_daniel", "Daniel", "male", "en-GB", "British", "Mature professional voice", "Measured British voice.", "D"),
    _v("hf_alpha", "Alpha", "female", "hi-IN", "Hindi", "Warm and natural", "Hindi female voice.", "C"),
    _v("hf_beta", "Beta", "female", "hi-IN", "Hindi", "Friendly storyteller", "Hindi female voice.", "C"),
    _v("hm_omega", "Omega", "male", "hi-IN", "Hindi", "Professional narrator", "Hindi male voice.", "C"),
    _v("hm_psi", "Psi", "male", "hi-IN", "Hindi", "Conversational voice", "Hindi male voice.", "C"),
    _v("jf_alpha", "Alpha", "female", "ja-JP", "Japanese", "Warm and natural", "Japanese female voice.", "C+"),
    _v("jf_gongitsune", "Gongitsune", "female", "ja-JP", "Japanese", "Emotional storyteller", "Japanese storytelling voice.", "C"),
    _v("jf_tebukuro", "Tebukuro", "female", "ja-JP", "Japanese", "Soft female narrator", "Japanese female voice.", "C"),
    _v("jm_kumo", "Kumo", "male", "ja-JP", "Japanese", "Calm and relaxing", "Japanese male voice.", "C-"),
    _v("ef_dora", "Dora", "female", "es", "Spanish", "Warm and natural", "Spanish female voice.", None),
    _v("em_alex", "Alex", "male", "es", "Spanish", "Professional narrator", "Spanish male voice.", None),
    _v("ff_siwis", "Siwis", "female", "fr-FR", "French", "Professional narrator", "French female voice (SIWIS dataset, CC BY).", "B-"),
    _v("if_sara", "Sara", "female", "it-IT", "Italian", "Warm and natural", "Italian female voice.", "C"),
    _v("im_nicola", "Nicola", "male", "it-IT", "Italian", "Professional narrator", "Italian male voice.", "C"),
    _v("pf_dora", "Dora", "female", "pt", "Brazilian", "Warm and natural", "Brazilian Portuguese female voice.", None),
    _v("pm_alex", "Alex", "male", "pt", "Brazilian", "Professional narrator", "Brazilian Portuguese male voice.", None),
    _v("zf_xiaoxiao", "Xiaoxiao", "female", "zh-CN", "Mandarin", "Bright and cheerful female voice", "Mandarin female voice.", "D"),
    _v("zf_xiaoyi", "Xiaoyi", "female", "zh-CN", "Mandarin", "Soft female narrator", "Mandarin female voice.", "D"),
    _v("zm_yunjian", "Yunjian", "male", "zh-CN", "Mandarin", "Documentary narrator", "Mandarin male voice.", "D"),
    _v("zm_yunxi", "Yunxi", "male", "zh-CN", "Mandarin", "Conversational voice", "Mandarin male voice.", "D"),
]


class KokoroProvider(TTSProvider):
    id = "kokoro"
    name = "Kokoro-82M"
    description = "Fast, lightweight open-weight model. Runs on a normal CPU; great English voices."
    license = "Apache-2.0"
    homepage = "https://huggingface.co/hexgrad/Kokoro-82M"
    SAMPLE_RATE = 24000

    def __init__(self) -> None:
        super().__init__()
        self._pipelines: dict[str, object] = {}
        self._model = None

    def get_capabilities(self) -> Capabilities:
        return Capabilities(speed=True, speed_method="native", max_chunk_chars=400, sample_rate=self.SAMPLE_RATE)

    def get_supported_languages(self) -> list[str]:
        return list(LANG_CODES)

    def get_available_voices(self, language: str | None = None) -> list[Voice]:
        return [v for v in VOICES if language is None or v.language == language]

    @property
    def device(self) -> str:
        return "cuda" if resolve_device(settings.kokoro_device).startswith("cuda") else "cpu"

    def is_installed(self) -> tuple[bool, str]:
        if importlib.util.find_spec("kokoro") is None:
            return False, "Kokoro is not installed. Run setup.bat to install it."
        if missing_weights(self.id):
            return False, "Kokoro model files are not downloaded yet. Run setup.bat (or scripts\\download_models.bat)."
        return True, ""

    def _check_language_deps(self, language: str) -> None:
        has_espeak = bool(shutil.which("espeak-ng") or shutil.which("espeak")) or (
            importlib.util.find_spec("espeakng_loader") is not None
        )
        if language in NEEDS_ESPEAK and not has_espeak:
            raise ProviderUnavailable(
                "This language needs eSpeak NG. Install it (setup.bat offers this) and restart VoiceCraft."
            )
        if language in EXTRA_PACKAGES:
            module, pkg = EXTRA_PACKAGES[language]
            if importlib.util.find_spec(module) is None:
                raise ProviderUnavailable(f"This language needs '{pkg}' installed on the server.")

    def _load(self) -> None:
        from kokoro import KModel

        self._model = KModel(repo_id=settings.kokoro_repo_id).to(self.device).eval()

    def _pipeline(self, language: str):
        from kokoro import KPipeline

        code = LANG_CODES[language]
        if code not in self._pipelines:
            self._pipelines[code] = KPipeline(lang_code=code, repo_id=settings.kokoro_repo_id, model=self._model)
        return self._pipelines[code]

    def _synthesize(self, text: str, options: SynthesisOptions) -> tuple[np.ndarray, int]:
        self._check_language_deps(options.language)
        pipeline = self._pipeline(options.language)
        parts: list[np.ndarray] = []
        # split_pattern=None: VoiceCraft already split the script sentence-aware.
        for result in pipeline(text, voice=options.voice, speed=float(options.speed), split_pattern=None):
            audio = result.audio if hasattr(result, "audio") else result[2]
            if audio is None:
                continue
            parts.append(audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio))
        if not parts:
            raise RuntimeError("Kokoro produced no audio for this section.")
        return np.concatenate(parts).astype(np.float32), self.SAMPLE_RATE
