"""Script preparation before speech synthesis.

Two modes:
* original – the user's exact words. Only speech formatting is applied
  (markdown symbols, invisible characters, extra spaces, optional skipping
  of [bracketed production notes]) plus the user's own pronunciation list.
* natural  – everything above, plus careful speech normalisation
  (abbreviations, currency, percentages, ISO dates, units, dashes, missing
  end punctuation). Meaning is never changed and nothing is added.

Every change is recorded so the user can review it before generating.
"""
from __future__ import annotations

import calendar
import re
import unicodedata
from dataclasses import asdict, dataclass, field

from app.text.segment import Chunk, chunk_paragraphs, split_paragraphs


@dataclass
class Change:
    kind: str
    before: str
    after: str
    count: int = 1


@dataclass
class PreparedScript:
    mode: str
    text: str
    paragraphs: list[str]
    chunks: list[Chunk]
    changes: list[Change] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "mode": self.mode,
            "text": self.text,
            "paragraph_count": len(self.paragraphs),
            "chunks": [asdict(c) for c in self.chunks],
            "changes": [asdict(c) for c in self.changes],
            "characters": len(self.text),
        }


class _Recorder:
    def __init__(self) -> None:
        self.changes: dict[tuple[str, str, str], Change] = {}

    def sub(self, kind: str, pattern: str | re.Pattern, repl, text: str, flags: int = 0) -> str:
        regex = pattern if isinstance(pattern, re.Pattern) else re.compile(pattern, flags)

        def _apply(m: re.Match) -> str:
            out = repl(m) if callable(repl) else m.expand(repl)
            if out != m.group(0):
                key = (kind, m.group(0), out)
                if key in self.changes:
                    self.changes[key].count += 1
                else:
                    self.changes[key] = Change(kind, m.group(0), out)
            return out

        return regex.sub(_apply, text)

    def note(self, kind: str, before: str, after: str, count: int = 1) -> None:
        key = (kind, before, after)
        if key in self.changes:
            self.changes[key].count += count
        else:
            self.changes[key] = Change(kind, before, after, count)


INVISIBLE = re.compile("[​‌‍⁠﻿­]")
ENGLISH = {"en-US", "en-GB", "en-IN"}

ABBREV = [
    (r"\be\.g\.,?", "for example,"),
    (r"\bi\.e\.,?", "that is,"),
    (r"\betc\.", "et cetera."),
    (r"\bvs\.?(?=\s)", "versus"),
    (r"\bapprox\.", "approximately"),
    (r"\bDr\.(?=\s+[A-Z])", "Doctor"),
    (r"\bProf\.(?=\s+[A-Z])", "Professor"),
    (r"\bNo\.(?=\s*\d)", "number"),
]
CURRENCY = {"$": "dollars", "₹": "rupees", "€": "euros", "£": "pounds", "¥": "yen"}
SCALE = {"k": "thousand", "K": "thousand", "m": "million", "M": "million", "b": "billion", "B": "billion", "bn": "billion", "T": "trillion"}
UNITS = {
    "km": "kilometers", "kg": "kilograms", "cm": "centimeters", "mm": "millimeters", "ms": "milliseconds",
    "GB": "gigabytes", "MB": "megabytes", "TB": "terabytes", "KB": "kilobytes", "GHz": "gigahertz",
    "MHz": "megahertz", "mph": "miles per hour", "kph": "kilometers per hour", "fps": "frames per second",
}


def _clean_formatting(text: str, rec: _Recorder, skip_bracketed: bool) -> str:
    text = unicodedata.normalize("NFC", text)
    text = INVISIBLE.sub("", text)
    text = text.replace("\t", " ").replace(" ", " ")
    text = rec.sub("formatting", r"(?m)^\s{0,3}#{1,6}\s+", "", text)
    text = rec.sub("formatting", r"\*\*(.+?)\*\*|__(.+?)__", lambda m: m.group(1) or m.group(2), text)
    text = rec.sub("formatting", r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"\1", text)
    text = rec.sub("formatting", r"`([^`]+)`", r"\1", text)
    text = rec.sub("formatting", r"(?m)^\s*[-*•–]\s+", "", text)
    text = rec.sub("formatting", r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", text)  # markdown links
    if skip_bracketed:
        text = rec.sub("production note skipped", r"\[[^\]\n]{1,200}\]", "", text)
    text = re.sub(r"[ ]{2,}", " ", text)
    text = re.sub(r"(?m)[ ]+$", "", text)
    return text.strip()


def _apply_dictionary(text: str, entries: list[dict], rec: _Recorder) -> str:
    for entry in sorted(entries, key=lambda e: -len(e.get("term", ""))):
        term, say = (entry.get("term") or "").strip(), (entry.get("say_as") or "").strip()
        if not term or not say:
            continue
        flags = 0 if entry.get("case_sensitive") else re.IGNORECASE
        if re.match(r"\w", term) and re.search(r"\w$", term):
            pattern = re.compile(rf"(?<!\w){re.escape(term)}(?!\w)", flags)
        else:
            pattern = re.compile(re.escape(term), flags)
        text = rec.sub("pronunciation", pattern, lambda m, s=say: s, text)
    return text


def _month_day_year(m: re.Match) -> str:
    year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if not (1 <= month <= 12 and 1 <= day <= 31):
        return m.group(0)
    return f"{calendar.month_name[month]} {day}, {year}"


def _currency(m: re.Match) -> str:
    symbol, amount, scale = m.group(1), m.group(2), m.group(3) or ""
    word = CURRENCY[symbol]
    if amount.strip() in {"1", "1.0", "1.00"} and not scale:
        word = word[:-1]
    scale_word = f" {SCALE[scale]}" if scale else ""
    return f"{amount}{scale_word} {word}"


def _normalize_english(text: str, rec: _Recorder) -> str:
    for pattern, repl in ABBREV:
        text = rec.sub("abbreviation", pattern, repl, text)
    text = rec.sub("date", r"\b(\d{4})-(\d{2})-(\d{2})\b", _month_day_year, text)
    text = rec.sub(
        "currency",
        r"([$₹€£¥])\s?(\d[\d,]*(?:\.\d+)?)(bn|[kKmMbBT])?\b",
        _currency,
        text,
    )
    text = rec.sub("percentage", r"(\d+(?:\.\d+)?)\s?%", r"\1 percent", text)
    text = rec.sub("range", r"\b(\d+)\s?[–-]\s?(\d+)\b(?!-)", r"\1 to \2", text)
    unit_names = "|".join(sorted(UNITS, key=len, reverse=True))
    text = rec.sub("unit", rf"\b(\d+(?:\.\d+)?)\s?({unit_names})\b", lambda m: f"{m.group(1)} {UNITS[m.group(2)]}", text)
    text = rec.sub("symbol", r"(?<=\w)\s?&\s?(?=\w)", " and ", text)
    text = rec.sub("symbol", r"(?<=\d)\s?°C\b", " degrees Celsius", text)
    text = rec.sub("symbol", r"(?<=\d)\s?°F\b", " degrees Fahrenheit", text)
    text = rec.sub("multiplier", r"\b(\d+)x\b", r"\1 times", text)
    return text


def _improve_punctuation(paragraphs: list[str], rec: _Recorder) -> list[str]:
    out = []
    for p in paragraphs:
        p2 = rec.sub("pause (dash to comma)", r"(\w)(\s+[—–]\s+|—)(?=\w)", r"\1, ", p)
        p2 = rec.sub("repeated punctuation", r"([!?])\1+", r"\1", p2)
        p2 = rec.sub("spacing", r"(\w)\s+([,.!?;:])(?!\w)", r"\1\2", p2)
        if p2 and p2.rstrip("\"'”’)")[-1:] not in ".!?…。！？।:;":
            tail = " ".join(p2.split()[-4:])
            rec.note("end punctuation", tail, tail + ".")
            p2 += "."
        out.append(p2)
    return out


def prepare_script(
    text: str,
    language: str,
    mode: str = "original",
    max_chunk_chars: int = 400,
    pronunciations: list[dict] | None = None,
    skip_bracketed: bool = True,
) -> PreparedScript:
    if mode not in {"original", "natural"}:
        raise ValueError("mode must be 'original' or 'natural'")
    rec = _Recorder()
    cleaned = _clean_formatting(text, rec, skip_bracketed)
    cleaned = _apply_dictionary(cleaned, pronunciations or [], rec)
    if mode == "natural" and language in ENGLISH:
        cleaned = _normalize_english(cleaned, rec)
    paragraphs = split_paragraphs(cleaned)
    if mode == "natural":
        paragraphs = _improve_punctuation(paragraphs, rec)
    paragraphs = [p for p in paragraphs if re.search(r"\w", p)]
    chunks = chunk_paragraphs(paragraphs, max_chunk_chars)
    return PreparedScript(mode, "\n\n".join(paragraphs), paragraphs, chunks, list(rec.changes.values()))


def count_words(text: str) -> int:
    cjk = len(re.findall(r"[぀-ヿ一-鿿가-힯]", text))
    latin = len(re.findall(r"[^\W\d_]+(?:['’][^\W\d_]+)?|\d+", re.sub(r"[぀-ヿ一-鿿가-힯]", " ", text)))
    return latin + cjk // 2
