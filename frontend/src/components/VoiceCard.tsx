import { Check, Heart, Loader2, Pause, Play } from "lucide-react";
import { motion } from "framer-motion";
import { Voice } from "../lib/api";
import { cx } from "../lib/format";

const GRADIENTS = [
  "from-violet-500 to-indigo-500",
  "from-indigo-500 to-sky-500",
  "from-fuchsia-500 to-violet-500",
  "from-coral-400 to-fuchsia-500",
  "from-sky-500 to-emerald-400",
  "from-amber-400 to-coral-500",
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export type PreviewState = "idle" | "loading" | "playing";

type Props = {
  voice: Voice;
  languageName: string;
  engineName?: string;
  selected: boolean;
  favorite: boolean;
  preview: PreviewState;
  disabledReason?: string;
  onPreview: () => void;
  onSelect: () => void;
  onFavorite: () => void;
};

export function VoiceCard({ voice, languageName, engineName, selected, favorite, preview, disabledReason, onPreview, onSelect, onFavorite }: Props) {
  const g = GRADIENTS[hash(voice.id) % GRADIENTS.length];
  return (
    <motion.article
      layout
      className={cx(
        "card relative flex flex-col gap-3 p-4 transition",
        selected ? "ring-2 ring-violet-500 dark:ring-violet-400" : "hover:-translate-y-0.5 hover:shadow-lift",
      )}
      aria-label={`${voice.name}, ${voice.personality}`}
    >
      <div className="flex items-start gap-3">
        <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-lg font-bold text-white", g)} aria-hidden>
          {voice.name.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold">{voice.name}</h3>
          <p className="truncate text-xs text-ink-faint dark:text-white/50">
            {voice.gender === "female" ? "Female" : "Male"} · {languageName} · {voice.accent}
          </p>
        </div>
        <button
          className={cx("btn-icon -mr-1 -mt-1", favorite && "text-coral-500 hover:text-coral-500")}
          aria-label={favorite ? `Remove ${voice.name} from favourites` : `Add ${voice.name} to favourites`}
          aria-pressed={favorite}
          onClick={onFavorite}
        >
          <Heart size={18} fill={favorite ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">
          {voice.personality}
        </span>
        {engineName && <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs font-medium dark:bg-white/10">{engineName}</span>}
        {voice.quality && (
          <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs font-medium dark:bg-white/10" title="Quality grade published by the model authors">
            Grade {voice.quality}
          </span>
        )}
      </div>
      <p className="hint min-h-[40px] text-[13px] leading-relaxed">{voice.description}</p>
      <div className="mt-auto flex gap-2">
        <button className="btn-ghost flex-1" onClick={onPreview} disabled={!!disabledReason} title={disabledReason} aria-label={`Play a sample of ${voice.name}`}>
          {preview === "loading" ? <Loader2 size={16} className="animate-spin" /> : preview === "playing" ? <Pause size={16} /> : <Play size={16} />}
          {preview === "loading" ? "Generating…" : preview === "playing" ? "Stop" : "Play sample"}
        </button>
        <button className={cx("flex-1", selected ? "btn-primary" : "btn-ghost")} onClick={onSelect} aria-pressed={selected}>
          {selected ? <Check size={16} /> : null}
          {selected ? "Selected" : "Select"}
        </button>
      </div>
    </motion.article>
  );
}
