"""Lightweight, offline language detection (optional helper for the UI).

Uses Unicode scripts first, then common-word counts for Latin languages.
It returns a best guess plus a confidence; the user always confirms.
"""
from __future__ import annotations

import re

SCRIPTS = [
    ("hi-IN", r"[ऀ-ॿ]"),
    ("te-IN", r"[ఀ-౿]"),
    ("ja-JP", r"[぀-ヿ]"),
    ("ko-KR", r"[가-힯]"),
    ("zh-CN", r"[一-鿿]"),
    ("ar", r"[؀-ۿ]"),
    ("ru-RU", r"[Ѐ-ӿ]"),
]
STOPWORDS = {
    "en-US": "the and is are you this that with for of to in it we our your",
    "es": "el la los las que de y en un una es por para con su",
    "fr-FR": "le la les des et est un une que pour dans vous nous avec",
    "de-DE": "der die das und ist nicht ein eine mit für auf wir sie ich",
    "it-IT": "il lo la gli che di e un una per con sono non della",
    "pt": "o a os as que de e um uma para com não você está",
}
_STOP = {k: set(v.split()) for k, v in STOPWORDS.items()}


def detect_language(text: str) -> dict:
    sample = text[:5000]
    letters = len(re.findall(r"\w", sample)) or 1
    for code, pattern in SCRIPTS:
        hits = len(re.findall(pattern, sample))
        # Japanese uses Han too: kana presence decides first (ordered above).
        if hits / letters > 0.2:
            return {"language": code, "confidence": round(min(1.0, hits / letters + 0.3), 2)}
    words = re.findall(r"[a-zà-ÿ]+", sample.lower())
    if not words:
        return {"language": None, "confidence": 0.0}
    scores = {code: sum(1 for w in words if w in stop) for code, stop in _STOP.items()}
    best = max(scores, key=scores.get)
    total = sum(scores.values()) or 1
    return {"language": best if scores[best] else None, "confidence": round(scores[best] / total, 2)}
