"""Provider registry and factory.

To add an engine: implement `TTSProvider`, add it to `REGISTRY`, and list its
id in the TTS_PROVIDERS environment variable. The frontend needs no change.
"""
from __future__ import annotations

from functools import lru_cache

from app.config import settings
from app.providers.base import TTSProvider
from app.providers.kokoro_provider import KokoroProvider
from app.providers.languages import LANGUAGES
from app.providers.qwen_provider import QwenTTSProvider

REGISTRY: dict[str, type[TTSProvider]] = {
    QwenTTSProvider.id: QwenTTSProvider,
    KokoroProvider.id: KokoroProvider,
}

_instances: dict[str, TTSProvider] = {}


def register_provider(provider: TTSProvider) -> None:
    """Register a ready-made provider instance (used by plugins and tests)."""
    _instances[provider.id] = provider


def get_provider(provider_id: str) -> TTSProvider:
    if provider_id in _instances:
        return _instances[provider_id]
    if provider_id not in REGISTRY or provider_id not in settings.enabled_providers:
        raise KeyError(f"Unknown or disabled voice engine '{provider_id}'.")
    _instances[provider_id] = REGISTRY[provider_id]()
    return _instances[provider_id]


def list_providers() -> list[TTSProvider]:
    ids = [p for p in settings.enabled_providers if p in REGISTRY]
    ids += [p for p in _instances if p not in ids]
    return [get_provider(p) for p in ids]


def language_matrix() -> list[dict]:
    """Every UI language with the engines that verifiably support it."""
    providers = list_providers()
    rows = []
    for code, lang in LANGUAGES.items():
        supported_by = [p.id for p in providers if code in p.get_supported_languages()]
        rows.append(
            {
                "code": code,
                "name": lang.name,
                "native": lang.native,
                "providers": supported_by,
                "note": "" if supported_by else _unsupported_note(code),
            }
        )
    return rows


@lru_cache(maxsize=None)
def _unsupported_note(code: str) -> str:
    notes = {
        "te-IN": "No installed engine speaks Telugu yet. A provider such as AI4Bharat's Indic Parler-TTS can be added (see docs/ADDING_ENGINES.md).",
        "en-IN": "No installed engine has a verified Indian-English accent yet. Use English (US) or English (UK) for now.",
        "ar": "No installed engine speaks Arabic yet.",
    }
    return notes.get(code, "No installed engine supports this language yet.")
