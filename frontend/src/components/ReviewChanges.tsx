import { ArrowRight, FileText, Sparkles } from "lucide-react";
import { Prepared } from "../lib/api";
import { CHANGE_LABELS } from "../lib/options";
import { Modal } from "./ui";

type Props = {
  open: boolean;
  prepared: Prepared | null;
  onClose: () => void;
  onUseOriginal: () => void;
  onConfirm: () => void;
};

export function ReviewChanges({ open, prepared, onClose, onUseOriginal, onConfirm }: Props) {
  if (!prepared) return null;
  const meaningful = prepared.changes.filter((c) => c.kind !== "spacing");
  return (
    <Modal open={open} onClose={onClose} title="Review changes before generating" wide>
      <p className="hint mb-5">
        Natural Narration only changes how things are <b>read aloud</b>. Your meaning stays the same and nothing new is added. Your original script in the
        editor is not modified.
      </p>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h3 className="mb-3 flex items-center gap-2 font-bold">
            <Sparkles size={16} className="text-violet-600" /> {meaningful.length} change{meaningful.length === 1 ? "" : "s"}
          </h3>
          {meaningful.length === 0 ? (
            <p className="hint">No changes were needed. Your script reads well as it is.</p>
          ) : (
            <ul className="flex max-h-[46vh] flex-col gap-2 overflow-y-auto pr-1">
              {meaningful.map((c, i) => (
                <li key={i} className="rounded-2xl border border-paper-line p-3 text-sm dark:border-night-line">
                  <span className="text-xs font-semibold text-ink-faint dark:text-white/50">
                    {CHANGE_LABELS[c.kind] ?? c.kind}
                    {c.count > 1 ? ` · ${c.count}×` : ""}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <del className="rounded bg-coral-400/15 px-1.5 py-0.5 text-coral-500 decoration-coral-500/60">{c.before || "(empty)"}</del>
                    <ArrowRight size={14} className="text-ink-faint" />
                    <ins className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-700 no-underline dark:text-emerald-300">{c.after || "(removed)"}</ins>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3 className="mb-3 flex items-center gap-2 font-bold">
            <FileText size={16} className="text-violet-600" /> What will be read · {prepared.chunks.length} sections
          </h3>
          <div className="max-h-[46vh] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-ink/[.03] p-4 text-[15px] leading-relaxed dark:bg-white/5">
            {prepared.text}
          </div>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button className="btn-ghost" onClick={onUseOriginal}>
          Use my original script instead
        </button>
        <button className="btn-primary" onClick={onConfirm}>
          Looks good, convert to voice
        </button>
      </div>
    </Modal>
  );
}
