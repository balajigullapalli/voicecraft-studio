// Browser port of backend/app/text (segment + prepare + detect), kept behaviour-compatible.
import type { Change, Pronunciation } from "../api";
import { skipCues } from "./cues";

const TERMINALS = ".!?…。！？।॥";
const CJK_TERMINALS = "。！？।॥";
const CLOSERS = "\"'”’)]»」』";
const ABBREVIATIONS = new Set(
  "mr mrs ms dr prof sr jr st vs etc e.g i.e inc ltd co corp no fig approx dept est mt ft u.s u.k a.m p.m jan feb mar apr jun jul aug sep sept oct nov dec vol ch".split(" "),
);

export type Chunk = { index: number; text: string; paragraph: number; ends_paragraph: boolean; ends_sentence: boolean };

const lastChar = (s: string) => s.replace(new RegExp(`[${CLOSERS.replace(/[\]\\]/g, "\\$&")}]+$`), "").slice(-1);

function isHeading(line: string) {
  if (line.startsWith("#")) return true;
  const short = line.length <= 60 && line.split(/\s+/).length <= 8;
  return short && !(TERMINALS + ",;").includes(line.slice(-1)) && /^[A-Z0-9][^.!?]{0,60}:?$/.test(line.trim());
}
const isListItem = (line: string) => /^\s*([-*•–]|\d{1,3}[.)])\s+/.test(line);

export function splitParagraphs(text: string): string[] {
  text = text.replace(/\r\n?/g, "\n");
  const blocks = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : [text];
  const out: string[] = [];
  for (const block of blocks) {
    let current = "";
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      if (!current) {
        current = line;
        continue;
      }
      const prevEnds = TERMINALS.includes(lastChar(current)) || current.endsWith(":");
      const continues = /^\p{Ll}/u.test(line) && !prevEnds;
      if (!continues && (prevEnds || isHeading(current) || isListItem(line))) {
        out.push(current);
        current = line;
      } else current = `${current} ${line}`;
    }
    if (current) out.push(current);
  }
  return out;
}

function isFalseStop(text: string, dot: number, end: number) {
  if (text[dot] !== ".") return false;
  const m = /([A-Za-z][A-Za-z.]*)$/.exec(text.slice(0, dot));
  const word = m ? m[1].toLowerCase() : "";
  const next = text.slice(end).trimStart().slice(0, 1);
  if (ABBREVIATIONS.has(word)) return !(word === "etc" && /\p{Lu}/u.test(next));
  if (word.length === 1 && /[A-Z]/.test(text[dot - 1])) return true;
  return !!next && /\p{Ll}/u.test(next);
}

export function splitSentences(p: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < p.length) {
    const ch = p[i];
    if (TERMINALS.includes(ch)) {
      let j = i;
      while (j + 1 < p.length && TERMINALS.includes(p[j + 1])) j++;
      while (j + 1 < p.length && CLOSERS.includes(p[j + 1])) j++;
      const end = j + 1;
      const next = end < p.length ? p[end] : "";
      let boundary: boolean;
      if (CJK_TERMINALS.includes(ch) || end >= p.length) boundary = true;
      else if (!/\s/.test(next)) boundary = false;
      else boundary = !isFalseStop(p, i, end);
      if (boundary) {
        const piece = p.slice(start, end).trim();
        if (piece) out.push(piece);
        start = end;
      }
      i = end;
      continue;
    }
    i++;
  }
  const tail = p.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function splitLong(sentence: string, max: number): string[] {
  if (sentence.length <= max) return [sentence];
  for (const [pattern, sep] of [[/(?<=[;:])\s+/, " "], [/(?<=,)\s+/, " "], [/\s+[—–-]\s+/, " — "], [/\s+/, " "]] as const) {
    const parts = sentence.split(pattern).filter(Boolean);
    if (parts.length > 1) {
      const pieces: string[] = [];
      let cur = "";
      for (const part of parts) {
        const cand = cur ? cur + sep + part : part;
        if (cand.length <= max || !cur) cur = cand;
        else {
          pieces.push(cur);
          cur = part;
        }
      }
      if (cur) pieces.push(cur);
      return pieces.every((x) => x.length <= max) ? pieces : pieces.flatMap((x) => splitLong(x, max));
    }
  }
  const hard: string[] = [];
  for (let k = 0; k < sentence.length; k += max) hard.push(sentence.slice(k, k + max));
  return hard;
}

export function chunkParagraphs(paragraphs: string[], maxChars = 300): Chunk[] {
  const max = Math.max(80, maxChars);
  const chunks: Chunk[] = [];
  paragraphs.forEach((paragraph, pIndex) => {
    const pieces: [string, boolean][] = [];
    for (const s of splitSentences(paragraph)) {
      const parts = splitLong(s, max);
      parts.forEach((part, k) => pieces.push([part, k === parts.length - 1]));
    }
    const joiner = /[぀-ヿ一-鿿]/.test(paragraph) ? "" : " ";
    const para: [string, boolean][] = [];
    let cur = "";
    let curEnds = true;
    for (const [piece, ends] of pieces) {
      const cand = cur ? cur + joiner + piece : piece;
      if (cand.length <= max) {
        cur = cand;
        curEnds = ends;
      } else {
        para.push([cur, curEnds]);
        cur = piece;
        curEnds = ends;
      }
    }
    if (cur) para.push([cur, curEnds]);
    para.forEach(([text, ends], k) => chunks.push({ index: chunks.length, text, paragraph: pIndex, ends_paragraph: k === para.length - 1, ends_sentence: ends }));
  });
  return chunks;
}

class Recorder {
  changes = new Map<string, Change>();
  sub(kind: string, pattern: RegExp, repl: string | ((m: RegExpExecArray) => string), text: string): string {
    const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
    return text.replace(re, (...args) => {
      const match = args[0] as string;
      const groups = args.slice(1, -2) as string[];
      const m = Object.assign([match, ...groups], { index: 0, input: text }) as unknown as RegExpExecArray;
      const out = typeof repl === "function" ? repl(m) : repl.replace(/\$(\d)/g, (_, n) => groups[Number(n) - 1] ?? "");
      if (out !== match) this.note(kind, match, out);
      return out;
    });
  }
  note(kind: string, before: string, after: string, count = 1) {
    const key = `${kind}\u0000${before}\u0000${after}`;
    const c = this.changes.get(key);
    if (c) c.count += count;
    else this.changes.set(key, { kind, before, after, count });
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CURRENCY: Record<string, string> = { $: "dollars", "₹": "rupees", "€": "euros", "£": "pounds", "¥": "yen" };
const SCALE: Record<string, string> = { k: "thousand", K: "thousand", m: "million", M: "million", b: "billion", B: "billion", bn: "billion", T: "trillion" };
const UNITS: Record<string, string> = {
  km: "kilometers", kg: "kilograms", cm: "centimeters", mm: "millimeters", ms: "milliseconds", GB: "gigabytes", MB: "megabytes",
  TB: "terabytes", KB: "kilobytes", GHz: "gigahertz", MHz: "megahertz", mph: "miles per hour", kph: "kilometers per hour", fps: "frames per second",
};

/** The visual and production cues that will not be read aloud (for the live list under the editor). */
export function findCues(text: string): Change[] {
  const rec = new Recorder();
  cleanFormatting(text, rec, true);
  return [...rec.changes.values()].filter((c) => / skipped$/.test(c.kind));
}

function cleanFormatting(text: string, rec: Recorder, skipBracketed: boolean) {
  text = text.normalize("NFC").replace(/[​‌‍⁠﻿­]/g, "").replace(/\t| /g, " ");
  text = rec.sub("formatting", /^\s{0,3}#{1,6}\s+/m, "", text);
  text = rec.sub("formatting", /\*\*(.+?)\*\*|__(.+?)__/, (m) => m[1] ?? m[2], text);
  text = rec.sub("formatting", /(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/, "$1", text);
  text = rec.sub("formatting", /`([^`]+)`/, "$1", text);
  text = rec.sub("formatting", /^\s*[-*•–]\s+/m, "", text);
  text = rec.sub("formatting", /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/, "$1", text);
  if (skipBracketed) text = skipCues(text, rec);
  return text.replace(/ {2,}/g, " ").replace(/ +$/gm, "").trim();
}

function applyDictionary(text: string, entries: Pronunciation[], rec: Recorder) {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const e of [...entries].sort((a, b) => b.term.length - a.term.length)) {
    const term = e.term.trim();
    const say = e.say_as.trim();
    if (!term || !say) continue;
    const flags = e.case_sensitive ? "gu" : "giu";
    const word = /^\w/.test(term) && /\w$/.test(term);
    text = rec.sub("pronunciation", new RegExp(word ? `(?<![\\p{L}\\p{N}_])${esc(term)}(?![\\p{L}\\p{N}_])` : esc(term), flags), () => say, text);
  }
  return text;
}

function normalizeEnglish(text: string, rec: Recorder) {
  const abbrev: [RegExp, string][] = [
    [/\be\.g\.,?/, "for example,"], [/\bi\.e\.,?/, "that is,"], [/\betc\./, "et cetera."], [/\bvs\.?(?=\s)/, "versus"],
    [/\bapprox\./, "approximately"], [/\bDr\.(?=\s+[A-Z])/, "Doctor"], [/\bProf\.(?=\s+[A-Z])/, "Professor"], [/\bNo\.(?=\s*\d)/, "number"],
  ];
  for (const [p, r] of abbrev) text = rec.sub("abbreviation", p, r, text);
  text = rec.sub("date", /\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => {
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${MONTHS[mo - 1]} ${d}, ${m[1]}` : m[0];
  }, text);
  text = rec.sub("currency", /([$₹€£¥])\s?(\d[\d,]*(?:\.\d+)?)(bn|[kKmMbBT])?\b/, (m) => {
    let word = CURRENCY[m[1]];
    if (["1", "1.0", "1.00"].includes(m[2]) && !m[3]) word = word.slice(0, -1);
    return `${m[2]}${m[3] ? ` ${SCALE[m[3]]}` : ""} ${word}`;
  }, text);
  text = rec.sub("percentage", /(\d+(?:\.\d+)?)\s?%/, "$1 percent", text);
  text = rec.sub("range", /\b(\d+)\s?[–-]\s?(\d+)\b(?!-)/, "$1 to $2", text);
  const units = Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|");
  text = rec.sub("unit", new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s?(${units})\\b`), (m) => `${m[1]} ${UNITS[m[2]]}`, text);
  text = rec.sub("symbol", /(?<=\w)\s?&\s?(?=\w)/, " and ", text);
  text = rec.sub("symbol", /(?<=\d)\s?°C\b/, " degrees Celsius", text);
  text = rec.sub("symbol", /(?<=\d)\s?°F\b/, " degrees Fahrenheit", text);
  text = rec.sub("multiplier", /\b(\d+)x\b/, "$1 times", text);
  return text;
}

function improvePunctuation(paragraphs: string[], rec: Recorder) {
  return paragraphs.map((p) => {
    let p2 = rec.sub("pause (dash to comma)", /(\w)(\s+[—–]\s+|—)(?=\w)/, "$1, ", p);
    p2 = rec.sub("repeated punctuation", /([!?])\1+/, "$1", p2);
    p2 = rec.sub("spacing", /(\w)\s+([,.!?;:])(?!\w)/, "$1$2", p2);
    if (p2 && !".!?…。！？।:;".includes(lastChar(p2))) {
      const tail = p2.split(/\s+/).slice(-4).join(" ");
      rec.note("end punctuation", tail, tail + ".");
      p2 += ".";
    }
    return p2;
  });
}

export function prepareScript(text: string, language: string, mode: "original" | "natural", maxChars: number, pronunciations: Pronunciation[], skipBracketed: boolean) {
  const rec = new Recorder();
  let cleaned = cleanFormatting(text, rec, skipBracketed);
  cleaned = applyDictionary(cleaned, pronunciations, rec);
  if (mode === "natural" && language.startsWith("en")) cleaned = normalizeEnglish(cleaned, rec);
  let paragraphs = splitParagraphs(cleaned);
  if (mode === "natural") paragraphs = improvePunctuation(paragraphs, rec);
  paragraphs = paragraphs.filter((p) => /[\p{L}\p{N}]/u.test(p));
  const chunks = chunkParagraphs(paragraphs, maxChars);
  return { text: paragraphs.join("\n\n"), paragraphs, chunks, changes: [...rec.changes.values()] };
}

export function detectLanguage(text: string): { language: string | null; confidence: number } {
  const sample = text.slice(0, 5000);
  const letters = (sample.match(/[\p{L}\p{N}]/gu) ?? []).length || 1;
  const scripts: [string, RegExp][] = [
    ["hi-IN", /[ऀ-ॿ]/g], ["te-IN", /[ఀ-౿]/g], ["ja-JP", /[぀-ヿ]/g], ["ko-KR", /[가-힯]/g],
    ["zh-CN", /[一-鿿]/g], ["ar", /[؀-ۿ]/g], ["ru-RU", /[Ѐ-ӿ]/g],
  ];
  for (const [code, re] of scripts) {
    const hits = (sample.match(re) ?? []).length;
    if (hits / letters > 0.2) return { language: code, confidence: Math.min(1, +(hits / letters + 0.3).toFixed(2)) };
  }
  const stop: Record<string, string> = {
    "en-US": "the and is are you this that with for of to in it we our your",
    es: "el la los las que de y en un una es por para con su",
    "fr-FR": "le la les des et est un une que pour dans vous nous avec",
    "de-DE": "der die das und ist nicht ein eine mit für auf wir sie ich",
    "it-IT": "il lo la gli che di e un una per con sono non della",
    pt: "o a os as que de e um uma para com não você está",
  };
  const words = sample.toLowerCase().match(/[a-zà-ÿ]+/g) ?? [];
  let best: string | null = null;
  let bestScore = 0;
  let total = 0;
  for (const [code, list] of Object.entries(stop)) {
    const set = new Set(list.split(" "));
    const score = words.filter((w) => set.has(w)).length;
    total += score;
    if (score > bestScore) {
      best = code;
      bestScore = score;
    }
  }
  return { language: best, confidence: total ? +(bestScore / total).toFixed(2) : 0 };
}
