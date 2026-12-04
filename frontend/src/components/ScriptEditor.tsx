import { AnimatePresence, motion } from "framer-motion";
import { ClipboardPaste, Clock, FileUp, Maximize2, Minimize2, RotateCcw, Save, Trash2, Type } from "lucide-react";
import { type DragEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../state";
import { prepareScript } from "../lib/browser/text";
import { countWords, formatDuration } from "../lib/format";
import { WORDS_PER_MINUTE } from "../lib/options";

export const PLACEHOLDER = `Paste your YouTube video script here...

Your script will be transformed into a natural, expressive voiceover.

You can paste an entire video script, including introductions, explanations, storytelling and conclusions.`;

function AutoTextarea({ value, onChange, minHeight, autoFocus }: { value: string; onChange: (v: string) => void; minHeight: number; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }, [value, minHeight]);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={PLACEHOLDER}
      spellCheck
      aria-label="Video script"
      className="block w-full resize-none bg-transparent px-6 py-5 text-[17px] leading-[1.75] text-ink outline-none placeholder:text-ink-faint/80 dark:text-white dark:placeholder:text-white/35"
      style={{ minHeight }}
    />
  );
}

export function ScriptEditor() {
  const { script, setScript, studio, toast, saveProject } = useApp();
  const [full, setFull] = useState(false);
  const [cleared, setCleared] = useState<string | null>(null);

  const stats = useMemo(() => {
    const words = countWords(script);
    // Narration time counts only what is read aloud (visual cues are skipped).
    const spoken = studio.skip_bracketed ? countWords(prepareScript(script, studio.language, "original", 300, [], true).text) : words;
    const seconds = (spoken / (WORDS_PER_MINUTE * (studio.speed || 1))) * 60;
    return { words, chars: script.length, seconds, spoken };
  }, [script, studio.speed, studio.skip_bracketed, studio.language]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [full]);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return toast("info", "Your clipboard is empty. Copy your script first.");
      setScript(script.trim() ? `${script.trimEnd()}\n\n${text}` : text);
      toast("success", "Script pasted.");
    } catch {
      toast("info", "Your browser blocked clipboard access. Click in the editor and press Ctrl+V instead.");
    }
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(txt|md|markdown|srt|text)$/i.test(file.name) && !file.type.startsWith("text/")) {
      return toast("info", "That doesn't look like a text file. Use a .txt or .md file.");
    }
    const text = await file.text();
    if (!text.trim()) return toast("info", `“${file.name}” is empty.`);
    // Appended as-is, so nothing you wrote is changed.
    setScript(script.trim() ? `${script.trimEnd()}\n\n${text}` : text);
    toast("success", `Added “${file.name}” to your script.`);
  };
  const dropProps = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      setDragging(false);
      void importFile(e.dataTransfer.files[0]);
    },
  };

  const clear = () => {
    if (!script) return;
    setCleared(script);
    setScript("");
    window.setTimeout(() => setCleared(null), 10000);
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-ghost" onClick={paste}>
        <ClipboardPaste size={16} /> Paste script
      </button>
      <button className="btn-ghost" onClick={() => fileInput.current?.click()} title="Import a .txt or .md file (or drop it on the editor)">
        <FileUp size={16} /> Import file
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".txt,.md,.markdown,.text,text/plain,text/markdown"
        className="hidden"
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {cleared !== null ? (
        <button
          className="btn-ghost"
          onClick={() => {
            setScript(cleared);
            setCleared(null);
          }}
        >
          <RotateCcw size={16} /> Undo clear
        </button>
      ) : (
        <button className="btn-ghost" onClick={clear} disabled={!script}>
          <Trash2 size={16} /> Clear script
        </button>
      )}
      <button className="btn-ghost" onClick={() => toast("success", `Saved “${saveProject().name}” to My Projects.`)} disabled={!script.trim()}>
        <Save size={16} /> Save project
      </button>
      <button className="btn-ghost" onClick={() => setFull((f) => !f)} aria-pressed={full}>
        {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        {full ? "Exit full screen" : "Full screen"}
      </button>
    </div>
  );

  const footer = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-paper-line px-6 py-3 text-sm text-ink-soft dark:border-night-line dark:text-white/60">
      <span className="inline-flex items-center gap-1.5">
        <Type size={15} /> <b className="tabular-nums text-ink dark:text-white">{stats.words.toLocaleString()}</b> words
      </span>
      <span className="tabular-nums">
        <b className="text-ink dark:text-white">{stats.chars.toLocaleString()}</b> characters
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Clock size={15} /> about <b className="text-ink dark:text-white">{stats.spoken ? formatDuration(stats.seconds) : "0 sec"}</b> of narration
      </span>
      <span className="ml-auto text-xs text-ink-faint dark:text-white/40">
        <kbd className="rounded border border-paper-line px-1 font-sans dark:border-night-line">Ctrl</kbd> +{" "}
        <kbd className="rounded border border-paper-line px-1 font-sans dark:border-night-line">Enter</kbd> to convert · autosaved on this device
      </span>
    </div>
  );

  return (
    <>
      <section className={`card relative overflow-hidden ${dragging ? "ring-2 ring-clay-500" : ""}`} aria-labelledby="script-title" {...dropProps}>
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-paper/85 font-display text-xl font-semibold text-clay-700 dark:bg-night/85 dark:text-clay-300">
            Drop your script file to add it
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
          <div>
            <h2 id="script-title" className="font-display text-xl font-semibold">
              Your script
            </h2>
            <p className="hint">No length limit. Paragraphs, punctuation and line breaks are kept.</p>
          </div>
          {toolbar}
        </div>
        <AutoTextarea value={script} onChange={setScript} minHeight={340} />
        {footer}
      </section>

      <AnimatePresence>
        {full && (
          <motion.div
            className="fixed inset-0 z-40 flex flex-col bg-paper dark:bg-night"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label="Full-screen script editor"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-paper-line px-6 py-3 dark:border-night-line">
              <h2 className="font-display text-xl font-semibold">Full-screen editor</h2>
              {toolbar}
            </div>
            <div className="flex-1 overflow-y-auto">
              <div className="mx-auto max-w-3xl">
                <AutoTextarea value={script} onChange={setScript} minHeight={600} autoFocus />
              </div>
            </div>
            {footer}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
