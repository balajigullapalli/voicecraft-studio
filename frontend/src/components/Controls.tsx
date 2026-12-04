import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Cpu, Gauge, Plus, SlidersHorizontal, Trash2, Zap } from "lucide-react";
import { useState } from "react";
import { Provider } from "../lib/api";
import { cx } from "../lib/format";
import { EMOTIONS, INTENSITIES, PAUSES, SPEEDS, STYLES } from "../lib/options";
import { useApp } from "../state";
import { Field, Segmented, Tip, Toggle } from "./ui";

export function EnginePicker() {
  const { catalog, studio, setStudio, toast } = useApp();
  const choose = (p: Provider) => {
    if (!p.languages.includes(studio.language)) {
      toast("info", `${p.name} doesn't speak the selected language, so the language was switched to English (US).`);
      setStudio({ provider: p.id, language: p.languages.includes("en-US") ? "en-US" : p.languages[0] });
    } else setStudio({ provider: p.id });
  };
  if (catalog.loading && !catalog.providers.length) return <div className="skeleton h-28" />;
  return (
    <div role="radiogroup" aria-label="Voice engine" className="grid gap-3">
      {catalog.providers.map((p) => {
        const on = p.id === studio.provider;
        const speaks = p.languages.includes(studio.language);
        return (
          <button
            key={p.id}
            role="radio"
            aria-checked={on}
            onClick={() => choose(p)}
            className={cx(
              "flex flex-col gap-1.5 rounded-2xl border p-4 text-left transition",
              on ? "border-violet-500 bg-violet-50/70 dark:border-violet-400 dark:bg-violet-500/15" : "border-paper-line bg-white hover:border-violet-300 dark:border-night-line dark:bg-white/5",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-bold">{p.name}</span>
              <span
                className={cx(
                  "rounded-full px-2 py-0.5 text-[11px] font-bold",
                  p.installed ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
                )}
              >
                {p.installed ? (p.status === "ready" ? "Loaded" : "Ready") : "Not set up"}
              </span>
            </span>
            <span className="text-[13px] leading-snug text-ink-soft dark:text-white/60">{p.description}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-faint dark:text-white/50">
              <span className="inline-flex items-center gap-1">
                {p.device === "cpu" ? <Cpu size={13} /> : <Zap size={13} />} {p.device === "cpu" ? "CPU" : "GPU"}
              </span>
              <span className="inline-flex items-center gap-1" title={p.speed.measured ? "Measured on this computer" : "Estimate until you generate something"}>
                <Gauge size={13} /> {p.speed.label}
                {p.speed.measured ? "" : " (est.)"}
              </span>
              {!speaks && <span className="text-amber-700 dark:text-amber-300">Doesn't speak this language</span>}
            </span>
            {!p.installed && <span className="text-xs text-amber-800 dark:text-amber-200">{p.install_hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function NarrationControls() {
  const { studio, setStudio, provider } = useApp();
  const caps = provider?.capabilities;
  if (!caps) return null;
  return (
    <div className="flex flex-col gap-6">
      {caps.speed && (
        <Field
          label="Speaking speed"
          tip={
            caps.speed_method === "instruction"
              ? "Qwen3-TTS has no speed dial, so VoiceCraft asks the model to speak slower or faster in its style instruction. Results vary a little."
              : "Changes the pace of the voice without changing its pitch."
          }
        >
          <Segmented label="Speaking speed" value={studio.speed} onChange={(v) => setStudio({ speed: v })} options={SPEEDS} />
        </Field>
      )}
      {caps.emotion && (
        <Field label="Emotion and delivery" tip="Tells the model how to feel while reading. It never changes your words.">
          <div role="radiogroup" aria-label="Emotion" className="flex flex-wrap gap-2">
            {EMOTIONS.map((e) => (
              <button key={e.value} role="radio" aria-checked={studio.emotion === e.value} onClick={() => setStudio({ emotion: e.value })} className={cx("chip", studio.emotion === e.value && "chip-on")}>
                <span aria-hidden className="text-violet-500">
                  {e.emoji}
                </span>
                {e.label}
              </button>
            ))}
          </div>
        </Field>
      )}
      {caps.intensity && (
        <Field label="Narration intensity" tip="How strongly the emotion comes through.">
          <Segmented label="Narration intensity" value={studio.intensity} onChange={(v) => setStudio({ intensity: v })} options={INTENSITIES} />
        </Field>
      )}
      {caps.narration_style && (
        <Field label="Narration style" tip="The kind of narrator the voice should sound like.">
          <Segmented label="Narration style" value={studio.narration_style} onChange={(v) => setStudio({ narration_style: v })} options={STYLES} />
        </Field>
      )}
      <Field label="Pauses" tip="VoiceCraft adds these pauses itself between sentences and paragraphs, so they work with every engine.">
        <Segmented label="Pauses" value={studio.pause_preset} onChange={(v) => setStudio({ pause_preset: v })} options={PAUSES} />
      </Field>
      {!caps.emotion && (
        <p className="rounded-2xl bg-ink/[.03] px-4 py-3 text-sm text-ink-soft dark:bg-white/5 dark:text-white/60">
          {provider?.name} reads with each voice's natural style. Emotion and style controls appear when you use an engine that supports them
          (Qwen3-TTS 1.7B). Pitch control is hidden because neither engine supports it reliably.
        </p>
      )}
    </div>
  );
}

export function AdvancedSettings() {
  const { studio, setStudio, provider } = useApp();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [say, setSay] = useState("");
  const maxChunk = provider?.capabilities.max_chunk_chars ?? 400;

  const addWord = () => {
    if (!term.trim() || !say.trim()) return;
    setStudio({ pronunciations: [...studio.pronunciations.filter((p) => p.term !== term.trim()), { term: term.trim(), say_as: say.trim() }] });
    setTerm("");
    setSay("");
  };

  return (
    <section className="card">
      <button className="flex w-full items-center justify-between gap-3 px-6 py-5 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex items-center gap-3">
          <SlidersHorizontal size={18} className="text-violet-600 dark:text-violet-300" />
          <span>
            <span className="block font-bold">Advanced settings</span>
            <span className="hint text-xs">Script preparation, pronunciation, audio quality and section size</span>
          </span>
        </span>
        <ChevronDown className={cx("transition", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid gap-8 border-t border-paper-line px-6 py-6 lg:grid-cols-2 dark:border-night-line">
              <div className="flex flex-col gap-6">
                <Field
                  label="Script mode"
                  tip="Natural Narration only improves how text is read aloud (e.g. “$5M” → “5 million dollars”). You will always see every change before anything is generated."
                >
                  <Segmented
                    label="Script mode"
                    value={studio.mode}
                    onChange={(v) => setStudio({ mode: v })}
                    options={[
                      { value: "original", label: "Original script" },
                      { value: "natural", label: "Natural narration" },
                    ] as const}
                  />
                </Field>
                <Toggle
                  checked={studio.skip_bracketed}
                  onChange={(v) => setStudio({ skip_bracketed: v })}
                  label="Skip visual and production cues"
                  help="Motion graphics, ON SCREEN notes (with their indented lines), B-roll, SFX, music and camera notes, [anything in square brackets], timestamps, section headings, TITLE/DESCRIPTION/TAGS blocks and the Visual column of script tables are not read aloud. VO: and Narrator: lines are read. A list under the script shows exactly what is skipped."
                />
                <Toggle
                  checked={studio.auto_detect}
                  onChange={(v) => setStudio({ auto_detect: v })}
                  label="Detect language automatically"
                  help="Suggests a language when you paste a script. You always confirm."
                />
                <Field label="Pronunciation dictionary" tip="Tell the voice how to say names, brands or abbreviations. Applied in both modes.">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input className="input" placeholder="Written as (e.g. SAM Pro)" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Written as" />
                    <input
                      className="input"
                      placeholder="Say it as (e.g. Sam Pro)"
                      value={say}
                      onChange={(e) => setSay(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addWord()}
                      aria-label="Say it as"
                    />
                    <button className="btn-ghost shrink-0" onClick={addWord} disabled={!term.trim() || !say.trim()}>
                      <Plus size={16} /> Add
                    </button>
                  </div>
                  {studio.pronunciations.length > 0 && (
                    <ul className="mt-2 flex flex-col divide-y divide-paper-line rounded-2xl border border-paper-line dark:divide-night-line dark:border-night-line">
                      {studio.pronunciations.map((p) => (
                        <li key={p.term} className="flex items-center gap-3 px-4 py-2 text-sm">
                          <b className="flex-1">{p.term}</b>
                          <span className="flex-1 text-ink-soft dark:text-white/60">→ {p.say_as}</span>
                          <button className="btn-icon" aria-label={`Remove ${p.term}`} onClick={() => setStudio({ pronunciations: studio.pronunciations.filter((x) => x.term !== p.term) })}>
                            <Trash2 size={15} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Field>
              </div>
              <div className="flex flex-col gap-6">
                <Field label="Download format">
                  <Segmented
                    label="Download format"
                    value={studio.output_format}
                    onChange={(v) => setStudio({ output_format: v })}
                    options={[
                      { value: "mp3", label: "MP3" },
                      { value: "wav", label: "WAV" },
                      { value: "both", label: "MP3 + WAV" },
                    ] as const}
                  />
                </Field>
                <Field label="MP3 quality" tip="192 kbps is great for narration. 256–320 kbps if you will edit and re-export the audio.">
                  <Segmented
                    label="MP3 quality"
                    value={studio.mp3_bitrate}
                    onChange={(v) => setStudio({ mp3_bitrate: v })}
                    options={[128, 192, 256, 320].map((b) => ({ value: b, label: `${b} kbps` }))}
                  />
                </Field>
                <Toggle
                  checked={studio.loudness_normalize}
                  onChange={(v) => setStudio({ loudness_normalize: v })}
                  label="YouTube loudness (−16 LUFS)"
                  help="Gentle two-pass FFmpeg loudness normalisation so every video sounds equally loud."
                />
                <Toggle checked={studio.trim_silence} onChange={(v) => setStudio({ trim_silence: v })} label="Trim extra silence" help="Removes long silences at the edges of each section." />
                <Field label="Section size" tip="Long scripts are split into sections at sentence boundaries. Smaller sections use less memory; larger ones keep longer phrasing.">
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={150}
                      max={Math.max(600, maxChunk)}
                      step={25}
                      value={studio.chunk_chars ?? maxChunk}
                      onChange={(e) => setStudio({ chunk_chars: Number(e.target.value) })}
                      className="flex-1 accent-violet-600"
                      aria-label="Section size in characters"
                    />
                    <span className="w-28 text-right text-sm tabular-nums">{studio.chunk_chars ?? maxChunk} characters</span>
                  </div>
                  {studio.chunk_chars !== null && (
                    <button className="self-start text-xs font-semibold text-violet-700 dark:text-violet-300" onClick={() => setStudio({ chunk_chars: null })}>
                      Reset to recommended ({maxChunk})
                    </button>
                  )}
                </Field>
                <p className="flex items-start gap-2 text-xs text-ink-faint dark:text-white/50">
                  <Tip text="Every section uses the same voice, speed, style and random seed so the whole voiceover sounds consistent." />
                  Same voice and settings are used for every section.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
