import { ChevronDown, EyeOff } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { findCues } from "../lib/browser/text";
import { CHANGE_LABELS } from "../lib/options";
import { useApp } from "../state";

/** Shows, live, which visual and production cues in the script will not be read aloud. */
export function SkippedCues() {
  const { script, studio, setStudio } = useApp();
  const text = useDeferredValue(script);
  const cues = useMemo(() => (studio.skip_bracketed && text.trim() ? findCues(text) : []), [text, studio.skip_bracketed]);
  const [open, setOpen] = useState(false);
  if (!cues.length) return null;
  const total = cues.reduce((n, c) => n + c.count, 0);

  return (
    <div className="rounded-2xl border border-paper-line bg-paper-card px-4 py-3 text-sm dark:border-night-line dark:bg-night-card">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <EyeOff size={16} className="shrink-0 text-clay-600 dark:text-clay-300" />
        <span className="flex-1">
          <b>{total}</b> visual or production {total === 1 ? "cue" : "cues"} won't be read aloud
        </span>
        <span className="text-xs text-ink-faint dark:text-white/50">{open ? "Hide" : "Show"}</span>
        <ChevronDown size={16} className={open ? "rotate-180 transition" : "transition"} />
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <ul className="max-h-64 space-y-1.5 overflow-auto pr-1">
            {cues.map((c, i) => (
              <li key={i} className="rounded-lg bg-ink/[0.04] px-3 py-2 dark:bg-white/5">
                <span className="block text-xs text-ink-faint dark:text-white/45">{CHANGE_LABELS[c.kind] ?? c.kind}</span>
                <span className="block whitespace-pre-wrap break-words font-mono text-[13px] text-ink-soft line-through decoration-ink/30 dark:text-white/65">
                  {c.before.trim().length > 240 ? `${c.before.trim().slice(0, 240)}…` : c.before.trim()}
                </span>
                {c.kind === "visual column skipped" && <span className="mt-1 block text-xs text-ink-faint dark:text-white/45">Only the narration column is read.</span>}
              </li>
            ))}
          </ul>
          <button className="text-xs font-semibold text-clay-600 hover:underline dark:text-clay-300" onClick={() => setStudio({ skip_bracketed: false })}>
            Read everything instead (turn off cue skipping)
          </button>
        </div>
      )}
    </div>
  );
}
