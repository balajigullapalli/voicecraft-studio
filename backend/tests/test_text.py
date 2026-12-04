from app.text.detect import detect_language
from app.text.prepare import count_words, prepare_script
from app.text.segment import chunk_paragraphs, split_paragraphs, split_sentences


def _joined(chunks):
    return " ".join(c.text for c in chunks)


def test_sentences_respect_abbreviations_decimals_and_initials():
    text = "Dr. Smith paid $3.50 at 5 p.m. today. J. R. R. Tolkien wrote it! Did it work? Yes."
    assert split_sentences(text) == [
        "Dr. Smith paid $3.50 at 5 p.m. today.",
        "J. R. R. Tolkien wrote it!",
        "Did it work?",
        "Yes.",
    ]


def test_cjk_and_hindi_sentence_ends():
    assert split_sentences("こんにちは。元気ですか？はい。") == ["こんにちは。", "元気ですか？", "はい。"]
    assert split_sentences("नमस्ते। आप कैसे हैं?") == ["नमस्ते।", "आप कैसे हैं?"]


def test_hard_wrapped_lines_are_rejoined_but_paragraphs_kept():
    text = "This line was hard\nwrapped mid sentence.\n\nSecond paragraph here."
    assert split_paragraphs(text) == ["This line was hard wrapped mid sentence.", "Second paragraph here."]


def test_single_newline_paragraphs_from_docs_paste():
    text = "First paragraph ends here.\nSecond paragraph starts.\nThird one!"
    assert split_paragraphs(text) == ["First paragraph ends here.", "Second paragraph starts.", "Third one!"]


def test_chunking_never_loses_reorders_or_duplicates_text():
    sentences = [f"Sentence number {i} has a few words in it." for i in range(300)]
    paragraphs = [" ".join(sentences[i : i + 7]) for i in range(0, 300, 7)]
    chunks = chunk_paragraphs(paragraphs, 200)
    assert all(len(c.text) <= 200 for c in chunks)
    assert _joined(chunks) == " ".join(paragraphs)
    assert [c.index for c in chunks] == list(range(len(chunks)))
    # Chunks end at sentence boundaries when sentences fit.
    assert all(c.text.endswith(".") for c in chunks)


def test_overlong_sentence_splits_at_natural_breaks():
    long = ", ".join(f"clause {i} goes here" for i in range(40)) + "."
    chunks = chunk_paragraphs([long], 120)
    assert len(chunks) > 1 and all(len(c.text) <= 120 for c in chunks)
    assert not chunks[0].ends_sentence and chunks[-1].ends_sentence
    assert _joined(chunks).replace(" ", "") == long.replace(" ", "")


def test_original_mode_keeps_words_and_reports_formatting():
    script = "## Intro\n\n**Welcome** to the 2026-12-03 show, e.g. 50% off!\n\n[B-ROLL: skyline]\n- Point one"
    p = prepare_script(script, "en-US", "original")
    assert "2026-12-03" in p.text and "e.g." in p.text and "50%" in p.text
    assert "**" not in p.text and "B-ROLL" not in p.text and "##" not in p.text
    kinds = {c.kind for c in p.changes}
    assert {"formatting", "visual cue skipped"} <= kinds
    assert "date" not in kinds


def test_natural_mode_normalizes_carefully_and_lists_every_change():
    script = "Dr. Lee earned $5.2M in 2019-2021 — up 25%, e.g. 3x growth. Meeting on 2026-12-03"
    p = prepare_script(script, "en-US", "natural")
    assert "Doctor Lee" in p.text
    assert "5.2 million dollars" in p.text
    assert "2019 to 2021" in p.text and "25 percent" in p.text and "3 times" in p.text
    assert "December 3, 2026." in p.text
    kinds = {c.kind for c in p.changes}
    assert {"abbreviation", "currency", "range", "percentage", "multiplier", "date", "end punctuation"} <= kinds


def test_natural_mode_does_not_touch_non_english_wording():
    p = prepare_script("Precio: 50% el 2026-12-03", "es", "natural")
    assert "50%" in p.text and "2026-12-03" in p.text


def test_pronunciation_dictionary_whole_words_only():
    p = prepare_script("ServiceNow SAM Pro and SAMPLE text.", "en-US", "original",
                       pronunciations=[{"term": "SAM", "say_as": "Sam"}])
    assert p.text == "ServiceNow Sam Pro and SAMPLE text."


def test_special_characters_survive():
    p = prepare_script("Café — naïve façade 😀 “quotes” & <tags>.", "en-US", "original")
    assert "Café" in p.text and "😀" in p.text and "“quotes”" in p.text


def test_empty_after_cleanup():
    assert prepare_script("[B-ROLL]\n\n   ", "en-US", "original").chunks == []


def test_detect_language():
    assert detect_language("नमस्ते, आप कैसे हैं? मैं ठीक हूँ।")["language"] == "hi-IN"
    assert detect_language("これは日本語の文章です。")["language"] == "ja-JP"
    assert detect_language("The quick brown fox and the lazy dog are in the park with you.")["language"] == "en-US"
    assert detect_language("Hola, ¿qué tal? El perro y la casa son para los niños.")["language"] == "es"


def test_word_count():
    assert count_words("Hello there, it's 2026!") == 4


CUE_SCRIPT = """## Scene 1 – Hook
[0:00 - 0:05]
**Visual:** Motion graphic of a credit meter draining to zero.
Hook (0-5s): Still paying for AI voiceovers?
(B-roll of someone staring at a pricing page)
Most AI voice tools run on credits. (Sound familiar?)

ON-SCREEN TEXT: "Credits: 0"
SFX: cash register
Narrator: So I built my own, with Claude. <MG: VoiceCraft logo pops in>

| Visual | Audio |
|---|---|
| Screen recording of the studio | Paste your script. |
| Zoom on voice cards | Pick a voice. |

EXT. OFFICE - DAY
CTA: Link in the description. {Lower third: github.com/example}
Editor's note: add captions here.
Thanks for watching!"""


def test_visual_cues_are_skipped_and_narration_kept():
    p = prepare_script(CUE_SCRIPT, "en-US", "original", 300, [], True)
    assert p.paragraphs == [
        "Still paying for AI voiceovers?",
        "Most AI voice tools run on credits. (Sound familiar?)",
        "So I built my own, with Claude.",
        "Paste your script.",
        "Pick a voice.",
        "Link in the description.",
        "Thanks for watching!",
    ]
    kinds = {c.kind for c in p.changes}
    assert {"visual cue skipped", "visual column skipped", "speaker label skipped", "section label skipped"} <= kinds


def test_cues_are_read_when_skipping_is_off():
    p = prepare_script("SFX: cash register\nHello there.", "en-US", "original", 300, [], False)
    assert "SFX: cash register" in p.text


SN_EXPECTED = [
    "Your catalog flow works when you test it as admin… then FAILS for every real end user. ONE setting causes it.",
    "A user with only snc_internal submits a catalog item from the portal. The flow runs as that user… "
    "tries to create the catalog task… and the ACL BLOCKS it.",
    "The flow fails with this error. No task ever reaches the fulfilment group.",
    "The fix: open Workflow Studio… New, Flow, or open your existing flow. Expand additional properties. "
    "Find Run as. Default: User who initiates session. Switch it to SYSTEM USER. Build the flow. Done.",
    "Now the flow runs as system… and the task is created for the fulfilment group.",
    "Always test as a real end user, not admin. Follow for more ServiceNow fixes.",
]


def test_structured_short_script_reads_only_the_voiceover():
    from pathlib import Path

    script = (Path(__file__).parent / "fixtures" / "servicenow_short.txt").read_text(encoding="utf-8")
    p = prepare_script(script, "en-US", "original", 300, [], True)
    assert p.paragraphs == SN_EXPECTED
    kinds = {c.kind for c in p.changes}
    assert {"visual cue skipped", "video details skipped", "section label skipped", "speaker label skipped"} <= kinds
