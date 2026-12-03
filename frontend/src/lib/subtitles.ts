import type { Job, Section } from "./api";

// Same timing the audio is assembled with (backend/app/audio/processing.py and lib/browser/audio.ts).
const LEAD = 0.15;
const PAUSES: Record<string, [number, number, number]> = {
  short: [0.06, 0.12, 0.45],
  natural: [0.08, 0.25, 0.75],
  long: [0.1, 0.4, 1.2],
};
const MAX_LINE = 42;
const MAX_LINES = 2;

type Timed = Section & { ends_sentence?: boolean };

function pauseAfter(s: Timed, preset: string): number {
  const [inside, sentence, paragraph] = PAUSES[preset] ?? PAUSES.natural;
  if (s.ends_paragraph) return paragraph;
  return (s.ends_sentence ?? true) ? sentence : inside;
}

function stamp(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** Break text into cues of at most two ~42-character lines. */
export function splitCues(text: string): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if (line && (line + " " + w).length > MAX_LINE) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  const cues: string[] = [];
  for (let i = 0; i < lines.length; i += MAX_LINES) cues.push(lines.slice(i, i + MAX_LINES).join("\n"));
  return cues;
}

/** Build an .srt file whose cues follow the finished voiceover's section timings. */
export function buildSrt(job: Pick<Job, "sections" | "config">): string {
  const preset = String(job.config.pause_preset ?? "natural");
  const sections = job.sections as Timed[];
  const out: string[] = [];
  let t = LEAD;
  let n = 1;
  sections.forEach((s, i) => {
    const cues = splitCues(s.text);
    const chars = cues.reduce((a, c) => a + c.length, 0) || 1;
    let start = t;
    for (const cue of cues) {
      const end = start + s.duration * (cue.length / chars);
      out.push(`${n++}\n${stamp(start)} --> ${stamp(end)}\n${cue}\n`);
      start = end;
    }
    t += s.duration + (i < sections.length - 1 ? pauseAfter(s, preset) : 0);
  });
  return out.join("\n");
}

export function srtFilename(audioName: string | undefined): string {
  return (audioName ?? "voiceover").replace(/\.(mp3|wav)$/i, "") + ".srt";
}
