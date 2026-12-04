// Visual and production cues in YouTube scripts (motion graphics, on-screen text, B-roll,
// SFX, timestamps, speaker labels…) that should never be read aloud.
// Keep these rules in sync with backend/app/text/cues.py.

export type CueRecorder = {
  sub(kind: string, pattern: RegExp, repl: string, text: string): string;
  note(kind: string, before: string, after: string): void;
};

// Words that start a non-spoken cue.
export const CUE_WORDS = [
  "motion graphics?", "mograph", "mgfx", "mg", "graphics?", "gfx", "vfx", "visuals?",
  "on[- ]?screen(?: text| graphics?)?", "text on screen", "screen text", "text overlay", "overlay",
  "lower[- ]thirds?", "title card", "super", "caption", "b[- ]?roll", "a[- ]?roll", "stock footage", "footage",
  "cut(?: to)?", "transition", "sfx", "sound effects?", "sound", "music", "bgm", "camera", "cam", "shot", "angle",
  "scene", "animation", "animate", "zoom(?: in| out)?", "pan", "insert", "screen ?recording", "screencast",
  "screenshot", "slide", "presentation", "ppt", "infographic", "chart", "diagram", "map", "logo", "image", "photo",
  "picture", "thumbnail", "end ?screen", "editor'?s? note", "note to editor", "edit note", "production note",
  "director'?s? note", "pop[- ]?up", "highlight", "display", "show on screen", "visual cue", "cue",
].join("|");

// A whole line that is a cue, e.g. "Motion graphic: logo spins in" or "ON SCREEN (0:05): …".
const CUE_LINE = new RegExp(String.raw`^[ \t]*(?:${CUE_WORDS})\s*\d*\s*(?:\([^)\n]*\))?\s*[:：][^\n]*$`, "gim");
// Cue words that are never spoken in brackets, so "(B-roll of the city)" needs no colon,
// while everyday words need one: "(Music: soft piano)" is skipped, "(sound familiar?)" is read.
export const STRONG_CUES = [
  "motion graphics?", "mograph", "mgfx", "mg", "gfx", "vfx", "visuals?", "on[- ]?screen(?: text| graphics?)?", "text on screen",
  "text overlay", "lower[- ]thirds?", "title card", "b[- ]?roll", "a[- ]?roll", "stock footage", "cut to", "transition", "sfx",
  "sound effects?", "bgm", "zoom in", "zoom out", "screen ?recording", "screencast", "end ?screen", "editor'?s? note",
  "note to editor", "edit note", "production note", "director'?s? note", "pop[- ]?up", "show on screen", "visual cue", "insert",
].join("|");
const CUE_INLINE = new RegExp(
  String.raw`[(<{«]\s*(?:(?:${STRONG_CUES})\b|(?:${CUE_WORDS})\s*\d*\s*[:：])[^()<>{}«»\n]{0,200}[)>}»]`,
  "gi",
);
// Square brackets are always production notes: [B-ROLL], [MUSIC UP], [Show the dashboard].
const SQUARE = /\[[^\]\n]{1,200}\]/g;
// Label-only lines: "Scene 3", "HOOK (0–5s)", "INTRO:", "EXT. OFFICE - DAY".
const LABEL_LINE =
  /^[ \t]*(?:(?:scene|shot|segment|sequence)\s*\d+\b[^\n]*|(?:hook|intro|introduction|outro|cta|call to action|conclusion|end screen|recap)\s*(?:\([^)\n]*\))?\s*[:：]?|(?:int|ext)\.\s[^\n]*)[ \t]*$/gim;
// Timestamps at the start of a line: "0:15", "[00:30 - 00:45]", "(1:05)".
const TIMESTAMP = /^[ \t]*[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:-|–|—|to)\s*\d{1,2}:\d{2}(?::\d{2})?)?[\])]?[ \t]*(?:[-–—:|][ \t]*)?/gim;
// Section labels in front of narration: "Hook (0-5s): Still paying for…" keeps the sentence.
const SECTION_PREFIX = /^[ \t]*(?:hook|intro|introduction|outro|cta|call to action|conclusion|recap)\s*(?:\([^)\n]*\))?\s*[:：][ \t]*(?=\S)/gim;
// Speaker labels are removed but what follows is read: "Narrator: Welcome back."
const SPEAKER = /^[ \t]*(?:narrator|narration|vo|v\.o\.|voice[- ]?over|host|presenter|speaker|audio|dialogue)\s*(?:\([^)\n]*\))?\s*[:：][ \t]*/gim;
const NARRATION_HEADER = /^(?:audio|voice ?over|vo|v\.o\.|narration|narrator|script|dialogue|spoken(?: words?)?|words)$/i;

const isRow = (l: string | undefined) => l !== undefined && /^\s*\|.*\|\s*$/.test(l);
const isSep = (l: string | undefined) => l !== undefined && /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/** Two-column scripts written as Markdown tables (Visual | Audio): keep only the narration column. */
function tableNarration(text: string, rec: CueRecorder): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (isRow(lines[i]) && isSep(lines[i + 1])) {
      const col = cells(lines[i]).findIndex((h) => NARRATION_HEADER.test(h.replace(/[*_`]/g, "").trim()));
      if (col >= 0) {
        const block = [lines[i], lines[i + 1]];
        const kept: string[] = [];
        let j = i + 2;
        while (isRow(lines[j])) {
          block.push(lines[j]);
          const c = (cells(lines[j])[col] ?? "").replace(/<br\s*\/?>/gi, " ").trim();
          if (c) kept.push(c);
          j++;
        }
        rec.note("visual column skipped", block.join("\n"), kept.join("\n\n"));
        out.push(kept.join("\n\n"));
        i = j - 1;
        continue;
      }
    }
    out.push(lines[i]);
  }
  return out.join("\n");
}

export function skipCues(text: string, rec: CueRecorder): string {
  text = tableNarration(text, rec);
  text = rec.sub("visual cue skipped", SQUARE, "", text);
  text = rec.sub("timestamp skipped", TIMESTAMP, "", text);
  text = rec.sub("visual cue skipped", CUE_LINE, "", text);
  text = rec.sub("visual cue skipped", CUE_INLINE, "", text);
  text = rec.sub("visual cue skipped", LABEL_LINE, "", text);
  text = rec.sub("section label skipped", SECTION_PREFIX, "", text);
  text = rec.sub("speaker label skipped", SPEAKER, "", text);
  return text;
}
