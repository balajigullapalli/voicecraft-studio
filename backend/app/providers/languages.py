"""Language registry.

Every language the UI can show is listed here once. Whether a language is
usable is decided by each provider's own verified support list, never here.
Adding a new language (e.g. another Indian language) is one entry.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str          # BCP-47 style code used across the API
    name: str          # Display name
    native: str        # Name in the language itself
    script_hint: str   # Unicode-range hint used by auto-detection ("latin", "devanagari", ...)


LANGUAGES: dict[str, Language] = {
    lang.code: lang
    for lang in [
        Language("en-US", "English (US)", "English", "latin"),
        Language("en-GB", "English (UK)", "English", "latin"),
        Language("en-IN", "English (India)", "English", "latin"),
        Language("hi-IN", "Hindi", "हिन्दी", "devanagari"),
        Language("te-IN", "Telugu", "తెలుగు", "telugu"),
        Language("ja-JP", "Japanese", "日本語", "japanese"),
        Language("de-DE", "German", "Deutsch", "latin"),
        Language("fr-FR", "French", "Français", "latin"),
        Language("es", "Spanish", "Español", "latin"),
        Language("it-IT", "Italian", "Italiano", "latin"),
        Language("pt", "Portuguese", "Português", "latin"),
        Language("zh-CN", "Chinese (Mandarin)", "中文", "han"),
        Language("ko-KR", "Korean", "한국어", "hangul"),
        Language("ar", "Arabic", "العربية", "arabic"),
        Language("ru-RU", "Russian", "Русский", "cyrillic"),
    ]
}


def get_language(code: str) -> Language | None:
    return LANGUAGES.get(code)
