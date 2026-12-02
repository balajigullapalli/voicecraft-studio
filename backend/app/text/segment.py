"""Paragraph and sentence segmentation, and sentence-aware chunking.

Rules: never reorder, never drop, never duplicate text. A sentence is only
split when it alone exceeds the chunk size, and then at the most natural
break available (; : , dash, then a space).
"""
from __future__ import annotations

import re
from dataclasses import dataclass

TERMINALS = ".!?…。！？।॥"
CJK_TERMINALS = "。！？"
CLOSERS = "\"'”’)]»」』"

ABBREVIATIONS = {
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "e.g", "i.e", "inc", "ltd",
    "co", "corp", "no", "fig", "approx", "dept", "est", "mt", "ft", "u.s", "u.k", "a.m", "p.m",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "vol", "ch",
}

_HEADING = re.compile(r"^\s*(#{1,6}\s+.+|[A-Z0-9][^.!?]{0,60}:?)\s*$")


def split_paragraphs(text: str) -> list[str]:
    """Split into paragraphs, re-joining lines that were hard-wrapped mid-sentence."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    blocks = re.split(r"\n\s*\n", text) if re.search(r"\n\s*\n", text) else [text]
    paragraphs: list[str] = []
    for block in blocks:
        current = ""
        for raw in block.split("\n"):
            line = raw.strip()
            if not line:
                continue
            if not current:
                current = line
                continue
            prev_ends = current.rstrip(CLOSERS)[-1:] in TERMINALS or current.endswith(":")
            continues = line[:1].islower() and not prev_ends
            if not continues and (prev_ends or _is_heading(current) or _is_list_item(line)):
                paragraphs.append(current)
                current = line
            else:
                current = f"{current} {line}"  # hard-wrapped continuation of the same sentence
        if current:
            paragraphs.append(current)
    return paragraphs


def _is_heading(line: str) -> bool:
    if line.startswith("#"):
        return True
    short = len(line) <= 60 and len(line.split()) <= 8
    return short and line[-1:] not in TERMINALS + ",;" and bool(_HEADING.match(line))


def _is_list_item(line: str) -> bool:
    return bool(re.match(r"^\s*([-*•–]|\d{1,3}[.)])\s+", line))


def split_sentences(paragraph: str) -> list[str]:
    sentences: list[str] = []
    start = 0
    i = 0
    n = len(paragraph)
    while i < n:
        ch = paragraph[i]
        if ch in TERMINALS:
            j = i
            while j + 1 < n and paragraph[j + 1] in TERMINALS:
                j += 1
            while j + 1 < n and paragraph[j + 1] in CLOSERS:
                j += 1
            end = j + 1
            next_char = paragraph[end] if end < n else ""
            if ch in CJK_TERMINALS or ch in "।॥":
                boundary = True
            elif end >= n:
                boundary = True
            elif not next_char.isspace():
                boundary = False  # e.g. "3.14", "U.S.A", "example.com"
            else:
                boundary = not _is_false_stop(paragraph, i, end)
            if boundary:
                piece = paragraph[start:end].strip()
                if piece:
                    sentences.append(piece)
                start = end
            i = end
            continue
        i += 1
    tail = paragraph[start:].strip()
    if tail:
        sentences.append(tail)
    return sentences


def _is_false_stop(text: str, dot_index: int, end: int) -> bool:
    if text[dot_index] != ".":
        return False
    word_match = re.search(r"([A-Za-z][A-Za-z.]*)$", text[:dot_index])
    word = word_match.group(1).lower() if word_match else ""
    rest = text[end:].lstrip()
    nxt = rest[:1]
    if word in ABBREVIATIONS:
        # "etc." can end a sentence: treat as a stop when followed by a capital.
        return not (word == "etc" and nxt.isupper())
    if len(word) == 1 and word.isalpha() and text[dot_index - 1].isupper():
        return True  # an initial, e.g. "J. R. R. Tolkien"
    if nxt and nxt.islower():
        return True
    return False


@dataclass
class Chunk:
    index: int
    text: str
    paragraph: int
    ends_paragraph: bool
    ends_sentence: bool = True


def _split_long(sentence: str, max_chars: int) -> list[str]:
    if len(sentence) <= max_chars:
        return [sentence]
    for pattern in (r"(?<=[;:])\s+", r"(?<=,)\s+", r"\s+[—–-]\s+", r"\s+"):
        parts = [p for p in re.split(pattern, sentence) if p]
        if len(parts) > 1:
            pieces: list[str] = []
            current = ""
            sep = " " if pattern != r"\s+[—–-]\s+" else " — "
            for part in parts:
                candidate = f"{current}{sep}{part}" if current else part
                if len(candidate) <= max_chars or not current:
                    current = candidate
                else:
                    pieces.append(current)
                    current = part
            if current:
                pieces.append(current)
            if all(len(p) <= max_chars for p in pieces):
                return pieces
            return [q for p in pieces for q in _split_long(p, max_chars)]
    # No spaces at all (e.g. CJK without punctuation): hard split as a last resort.
    return [sentence[i : i + max_chars] for i in range(0, len(sentence), max_chars)]


def chunk_paragraphs(paragraphs: list[str], max_chars: int = 400) -> list[Chunk]:
    """Pack whole sentences into chunks of at most max_chars, never crossing paragraphs."""
    max_chars = max(80, max_chars)
    chunks: list[Chunk] = []
    for p_index, paragraph in enumerate(paragraphs):
        pieces: list[tuple[str, bool]] = []  # (text, ends a sentence)
        for sentence in split_sentences(paragraph):
            parts = _split_long(sentence, max_chars)
            pieces += [(part, i == len(parts) - 1) for i, part in enumerate(parts)]
        joiner = "" if re.search(r"[぀-ヿ一-鿿]", paragraph) else " "
        current, current_ends = "", True
        para_chunks: list[tuple[str, bool]] = []
        for piece, ends in pieces:
            candidate = f"{current}{joiner}{piece}" if current else piece
            if len(candidate) <= max_chars:
                current, current_ends = candidate, ends
            else:
                para_chunks.append((current, current_ends))
                current, current_ends = piece, ends
        if current:
            para_chunks.append((current, current_ends))
        for k, (text, ends) in enumerate(para_chunks):
            chunks.append(Chunk(len(chunks), text, p_index, k == len(para_chunks) - 1, ends))
    return chunks
