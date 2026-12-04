"""Visual and production cues in YouTube scripts that should never be read aloud.

Motion graphics, on-screen text, B-roll, SFX, timestamps, scene labels, speaker labels
and the visual column of two-column (Visual | Audio) Markdown tables.
Keep these rules in sync with frontend/src/lib/browser/cues.ts.
"""

from __future__ import annotations

import re
from typing import Protocol

CUE_WORDS = "|".join([
    r"motion graphics?", r"mograph", r"mgfx", r"mg", r"graphics?", r"gfx", r"vfx", r"visuals?",
    r"on[- ]?screen(?: text| graphics?)?", r"text on screen", r"screen text", r"text overlay", r"overlay",
    r"lower[- ]thirds?", r"title card", r"super", r"caption", r"b[- ]?roll", r"a[- ]?roll", r"stock footage", r"footage",
    r"cut(?: to)?", r"transition", r"sfx", r"sound effects?", r"sound", r"music", r"bgm", r"camera", r"cam", r"shot", r"angle",
    r"scene", r"animation", r"animate", r"zoom(?: in| out)?", r"pan", r"insert", r"screen ?recording", r"screencast",
    r"screenshot", r"slide", r"presentation", r"ppt", r"infographic", r"chart", r"diagram", r"map", r"logo", r"image", r"photo",
    r"picture", r"thumbnail", r"end ?screen", r"editor'?s? note", r"note to editor", r"edit note", r"production note",
    r"director'?s? note", r"pop[- ]?up", r"highlight", r"display", r"show on screen", r"visual cue", r"cue",
])
# Never spoken inside brackets, so "(B-roll of the city)" needs no colon; everyday words need one.
STRONG_CUES = "|".join([
    r"motion graphics?", r"mograph", r"mgfx", r"mg", r"gfx", r"vfx", r"visuals?", r"on[- ]?screen(?: text| graphics?)?",
    r"text on screen", r"text overlay", r"lower[- ]thirds?", r"title card", r"b[- ]?roll", r"a[- ]?roll", r"stock footage",
    r"cut to", r"transition", r"sfx", r"sound effects?", r"bgm", r"zoom in", r"zoom out", r"screen ?recording", r"screencast",
    r"end ?screen", r"editor'?s? note", r"note to editor", r"edit note", r"production note", r"director'?s? note",
    r"pop[- ]?up", r"show on screen", r"visual cue", r"insert",
])

FLAGS = re.IGNORECASE | re.MULTILINE
SQUARE = re.compile(r"\[[^\]\n]{1,200}\]")
TIMESTAMP = re.compile(
    r"^[ \t]*[\[(]?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:-|–|—|to)\s*\d{1,2}:\d{2}(?::\d{2})?)?[\])]?[ \t]*(?:[-–—:|][ \t]*)?", FLAGS
)
CUE_LINE = re.compile(rf"^[ \t]*(?:{CUE_WORDS})\s*\d*\s*(?:\([^)\n]*\))?\s*[:：][^\n]*$", FLAGS)
CUE_INLINE = re.compile(
    rf"[(<{{«]\s*(?:(?:{STRONG_CUES})\b|(?:{CUE_WORDS})\s*\d*\s*[:：])[^()<>{{}}«»\n]{{0,200}}[)>}}»]", re.IGNORECASE
)
LABEL_LINE = re.compile(
    r"^[ \t]*(?:(?:scene|shot|segment|sequence)\s*\d+\b[^\n]*"
    r"|(?:hook|intro|introduction|outro|cta|call to action|conclusion|end screen|recap)\s*(?:\([^)\n]*\))?\s*[:：]?"
    r"|(?:int|ext)\.\s[^\n]*)[ \t]*$",
    FLAGS,
)
SECTION_PREFIX = re.compile(
    r"^[ \t]*(?:hook|intro|introduction|outro|cta|call to action|conclusion|recap)\s*(?:\([^)\n]*\))?\s*[:：][ \t]*(?=\S)", FLAGS
)
SPEAKER = re.compile(
    r"^[ \t]*(?:narrator|narration|vo|v\.o\.|voice[- ]?over|host|presenter|speaker|audio|dialogue)\s*(?:\([^)\n]*\))?\s*[:：][ \t]*",
    FLAGS,
)
NARRATION_HEADER = re.compile(
    r"^(?:audio|voice ?over|vo|v\.o\.|narration|narrator|script|dialogue|spoken(?: words?)?|words)$", re.IGNORECASE
)
ROW = re.compile(r"^\s*\|.*\|\s*$")
SEP = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$")


class Recorder(Protocol):
    def sub(self, kind: str, pattern, repl, text: str) -> str: ...
    def note(self, kind: str, before: str, after: str, count: int = 1) -> None: ...


def _cells(line: str) -> list[str]:
    return [c.strip() for c in re.sub(r"^\||\|$", "", line.strip()).split("|")]


def _table_narration(text: str, rec: Recorder) -> str:
    lines = text.split("\n")
    out: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if ROW.match(line) and i + 1 < len(lines) and SEP.match(lines[i + 1]):
            header = [re.sub(r"[*_`]", "", h).strip() for h in _cells(line)]
            col = next((k for k, h in enumerate(header) if NARRATION_HEADER.match(h)), -1)
            if col >= 0:
                block, kept = [line, lines[i + 1]], []
                j = i + 2
                while j < len(lines) and ROW.match(lines[j]):
                    block.append(lines[j])
                    cells = _cells(lines[j])
                    cell = re.sub(r"<br\s*/?>", " ", cells[col] if col < len(cells) else "", flags=re.IGNORECASE).strip()
                    if cell:
                        kept.append(cell)
                    j += 1
                rec.note("visual column skipped", "\n".join(block), "\n\n".join(kept))
                out.append("\n\n".join(kept))
                i = j
                continue
        out.append(line)
        i += 1
    return "\n".join(out)


def skip_cues(text: str, rec: Recorder) -> str:
    text = _table_narration(text, rec)
    text = rec.sub("visual cue skipped", SQUARE, "", text)
    text = rec.sub("timestamp skipped", TIMESTAMP, "", text)
    text = rec.sub("visual cue skipped", CUE_LINE, "", text)
    text = rec.sub("visual cue skipped", CUE_INLINE, "", text)
    text = rec.sub("visual cue skipped", LABEL_LINE, "", text)
    text = rec.sub("section label skipped", SECTION_PREFIX, "", text)
    text = rec.sub("speaker label skipped", SPEAKER, "", text)
    return text
