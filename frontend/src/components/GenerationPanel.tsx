import { motion } from "framer-motion";
import { AlertTriangle, Ban, Captions, Check, ChevronDown, Download, Loader2, Play, RefreshCw, Shuffle, UserRound, X } from "lucide-react";
import { useState } from "react";
import { api, Job } from "../lib/api";
import { cx, formatClock, formatDuration } from "../lib/format";
import { buildSrt, srtFilename } from "../lib/subtitles";
import { useApp } from "../state";
import { AudioPlayer } from "./AudioPlayer";

const STAGE_LABELS: Record<Job["stage"], string> = {
  preparing: "Preparing script",
  splitting: "Splitting script into sections",
  generating: "Generating speech",
  processing: "Processing audio",
  combining: "Combining audio sections",
  converting: "Converting to MP3",
  finalizing: "Finalizing download",
};
const STAGES = Object.keys(STAGE_LABELS) as Job["stage"][];

function LiveWave() {
  return (
    <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden>
      {Array.from({ length: 28 }).map((_, i) => (
        <span
          key={i}
          className="w-1.5 origin-center animate-wave rounded-full bg-clay-500 motion-reduce:animate-none"
          style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${(i % 7) * 0.12}s` }}
        />
      ))}
    </div>
  );
}

type Props = {
  job: Job;
  onCancel: () => void;
  onRegenerate: (newSeed: boolean) => void;
  onResume: () => void;
  onChangeVoice: () => void;
  onDismiss: () => void;
  onRegenerateSection: (index: number) => void;
};

export function GenerationPanel({ job, onCancel, onRegenerate, onResume, onChangeVoice, onDismiss, onRegenerateSection }: Props) {
  const { catalog } = useApp();
  const [showSections, setShowSections] = useState(false);
  const busy = job.status === "queued" || job.status === "running";
  const p = job.progress;
  const lang = catalog.languages.find((l) => l.code === job.config.language)?.name ?? job.config.language;
  const engine = catalog.providers.find((x) => x.id === job.config.provider)?.name ?? job.config.provider;
  const current = job.sections.find((s) => s.status === "generating");

  return (
    <motion.section layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden" aria-live="polite" aria-label="Voiceover generation">
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
        <div>
          <h2 className="font-display text-xl font-semibold">
            {busy ? "Creating your voiceover" : job.status === "completed" ? "Your voiceover is ready" : job.status === "cancelled" ? "Generation cancelled" : "Generation stopped"}
          </h2>
          <p className="hint">
            {job.voice_label} · {engine} · {lang}
            {job.duration_seconds ? ` · ${formatClock(job.duration_seconds)}` : ""}
          </p>
        </div>
        {busy ? (
          <button className="btn-ghost" onClick={onCancel}>
            <Ban size={16} /> Cancel generation
          </button>
        ) : (
          <button className="btn-icon" aria-label="Close" onClick={onDismiss}>
            <X size={18} />
          </button>
        )}
      </div>

      {busy && (
        <div className="px-6 pb-6 pt-4">
          <LiveWave />
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">
              Step {job.stage_index} of {job.stages_total}: {job.status === "queued" ? "Waiting to start" : STAGE_LABELS[job.stage]}
              {job.stage === "generating" && p.sections_total > 0 && (
                <span className="font-normal text-ink-soft dark:text-white/60">
                  {" "}
                  · section {Math.min(p.sections_done + 1, p.sections_total)} of {p.sections_total}
                </span>
              )}
            </p>
            {p.percent !== null && job.stage === "generating" && <span className="text-2xl font-extrabold tabular-nums">{Math.floor(p.percent)}%</span>}
          </div>
          {p.percent !== null && job.stage === "generating" ? (
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10" role="progressbar" aria-valuenow={Math.floor(p.percent)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${p.percent}%` }} />
            </div>
          ) : (
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink/10 dark:bg-white/10" aria-hidden>
              <div className="h-full w-1/3 animate-pulse rounded-full bg-brand/60" />
            </div>
          )}
          <p className="hint mt-3 text-xs">
            {p.eta_seconds !== null
              ? `About ${formatDuration(p.eta_seconds)} left, based on the speed measured so far.`
              : job.stage === "generating" && p.sections_done === 0
                ? "The first section can take longer while the voice model loads. A time estimate appears after it finishes."
                : "Working…"}
            {" "}You can leave this page; the voiceover keeps going and will be here when you return.
          </p>
          {job.note && <p className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-800 dark:bg-violet-500/15 dark:text-violet-100">{job.note}</p>}
          {current && <p className="mt-3 line-clamp-2 rounded-xl bg-ink/[.03] px-3 py-2 text-sm italic text-ink-soft dark:bg-white/5 dark:text-white/60">“{current.text}”</p>}
          <ol className="mt-5 grid gap-1.5 text-sm sm:grid-cols-2">
            {STAGES.map((s, i) => {
              const done = i + 1 < job.stage_index;
              const now = i + 1 === job.stage_index && job.status === "running";
              return (
                <li key={s} className={cx("flex items-center gap-2", done ? "text-ink dark:text-white" : now ? "font-semibold text-violet-700 dark:text-violet-300" : "text-ink-faint dark:text-white/40")}>
                  {done ? <Check size={15} className="text-emerald-500" /> : now ? <Loader2 size={15} className="animate-spin" /> : <span className="h-[15px] w-[15px] rounded-full border border-current opacity-50" />}
                  {STAGE_LABELS[s]}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {job.status === "completed" && (
        <div className="flex flex-col gap-5 px-6 pb-6 pt-4">
          <AudioPlayer src={api.audioUrl(job.id, job.outputs.mp3 ? "mp3" : "wav")} title={job.outputs.mp3 ?? job.outputs.wav ?? "Voiceover"} />
          <div className="flex flex-wrap gap-2">
            {job.outputs.mp3 && (
              <a className="btn-primary" href={api.audioUrl(job.id, "mp3", true)} download={job.outputs.mp3}>
                <Download size={16} /> Download MP3
              </a>
            )}
            {job.outputs.wav && (
              <a className="btn-ghost" href={api.audioUrl(job.id, "wav", true)} download={job.outputs.wav}>
                <Download size={16} /> Download WAV
              </a>
            )}
            {job.sections.length > 0 && job.sections.every((x) => x.status === "done") && (
              <button
                className="btn-ghost"
                onClick={() => {
                  const url = URL.createObjectURL(new Blob([buildSrt(job)], { type: "application/x-subrip" }));
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = srtFilename(job.outputs.mp3 ?? job.outputs.wav);
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
                }}
                title="Subtitle file timed to this voiceover, ready for YouTube"
              >
                <Captions size={16} /> Download subtitles (.srt)
              </button>
            )}
            <button className="btn-ghost" onClick={() => onRegenerate(false)} title="Generate again with the current settings">
              <RefreshCw size={16} /> Regenerate voiceover
            </button>
            <button className="btn-ghost" onClick={() => onRegenerate(true)} title="Same settings, a fresh take with different natural variation">
              <Shuffle size={16} /> Generate another version
            </button>
            <button className="btn-ghost" onClick={onChangeVoice}>
              <UserRound size={16} /> Change voice
            </button>
          </div>
        </div>
      )}

      {(job.status === "failed" || job.status === "cancelled") && (
        <div className="px-6 pb-6 pt-4">
          {job.error && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl bg-coral-400/10 px-4 py-3 text-sm">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-coral-500" /> {job.error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {job.resumable && (
              <button className="btn-primary" onClick={onResume}>
                <RefreshCw size={16} /> Resume ({p.sections_done} of {p.sections_total} sections already done)
              </button>
            )}
            <button className="btn-ghost" onClick={() => onRegenerate(false)}>
              Start over
            </button>
          </div>
        </div>
      )}

      {job.sections.length > 0 && !busy && (
        <div className="border-t border-paper-line dark:border-night-line">
          <button className="flex w-full items-center justify-between px-6 py-4 text-sm font-semibold" aria-expanded={showSections} onClick={() => setShowSections((s) => !s)}>
            Inspect sections ({job.sections.length})
            <ChevronDown size={18} className={cx("transition", showSections && "rotate-180")} />
          </button>
          {showSections && (
            <ol className="max-h-[420px] overflow-y-auto px-6 pb-5">
              {job.sections.map((s) => (
                <li key={s.index} className="flex items-start gap-3 border-t border-paper-line py-3 first:border-t-0 dark:border-night-line">
                  <span className="mt-0.5 w-8 shrink-0 text-xs font-bold tabular-nums text-ink-faint">#{s.index + 1}</span>
                  <p className="flex-1 text-sm leading-relaxed">
                    {s.text}
                    {s.error && <span className="mt-1 block text-xs text-coral-500">{s.error}</span>}
                  </p>
                  {s.status === "done" ? (
                    <span className="flex shrink-0 gap-1">
                      <button className="btn-icon" aria-label={`Play section ${s.index + 1}`} onClick={() => void new Audio(api.sectionUrl(job.id, s.index)).play()}>
                        <Play size={16} />
                      </button>
                      <button className="btn-icon" aria-label={`Regenerate section ${s.index + 1}`} title="Regenerate only this section" onClick={() => onRegenerateSection(s.index)}>
                        <RefreshCw size={16} />
                      </button>
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-ink/5 px-2 py-1 text-xs dark:bg-white/10">{s.status}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </motion.section>
  );
}
