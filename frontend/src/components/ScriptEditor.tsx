import { AnimatePresence, motion } from "framer-motion";
import { ClipboardPaste, Clock, Maximize2, Minimize2, RotateCcw, Save, Trash2, Type } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../state";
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
    const seconds = (words / (WORDS_PER_MINUTE * (studio.speed || 1))) * 60;
    return { words, chars: script.length, seconds };
  }, [script, studio.speed]);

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
        <Clock size={15} /> about <b className="text-ink dark:text-white">{stats.words ? formatDuration(stats.seconds) : "0 sec"}</b> of narration
      </span>
      <span className="ml-auto text-xs text-ink-faint dark:text-white/40">Autosaved on this computer</span>
    </div>
  );

  return (
    <>
      <section className="card overflow-hidden" aria-labelledby="script-title">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
          <div>
            <h2 id="script-title" className="text-lg font-bold">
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
              <h2 className="text-lg font-bold">Full-screen editor</h2>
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
