import { motion } from "framer-motion";
import { AlertTriangle, ArrowRight, Loader2, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AdvancedSettings, EnginePicker, NarrationControls } from "../components/Controls";
import { GenerationPanel } from "../components/GenerationPanel";
import { LanguagePicker } from "../components/LanguagePicker";
import { ReviewChanges } from "../components/ReviewChanges";
import { ScriptEditor } from "../components/ScriptEditor";
import { SkippedCues } from "../components/SkippedCues";
import { ServerOffline, Tip } from "../components/ui";
import { VoiceGrid } from "../components/VoiceGrid";
import { MyVoicePanel, POCKET_ID } from "../components/MyVoicePanel";
import { useActiveJob } from "../hooks/useJob";
import { api, ApiError, BROWSER_MODE, GenerateBody, Prepared } from "../lib/api";
import { cx } from "../lib/format";
import { useApp } from "../state";

function Step({ n, title, tip, children }: { n: number; title: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-xs font-bold text-white">{n}</span>
        <h2 className="font-bold">{title}</h2>
        {tip && <Tip text={tip} />}
      </div>
      {children}
    </div>
  );
}

export function StudioPage() {
  const app = useApp();
  const { catalog, script, studio, setStudio, provider, voice, toast, setActiveJobId, activeJobId } = app;
  const { job, poll } = useActiveJob();
  const [submitting, setSubmitting] = useState(false);
  const [review, setReview] = useState<Prepared | null>(null);
  const [suggested, setSuggested] = useState<string | null>(null);
  const voicesRef = useRef<HTMLDivElement>(null);
  const hasText = script.trim().length > 0;
  const busy = job?.status === "queued" || job?.status === "running";

  // Optional language auto-detection (user confirms).
  useEffect(() => {
    if (!studio.auto_detect || script.trim().length < 40) return setSuggested(null);
    const t = window.setTimeout(async () => {
      try {
        const r = await api.detectLanguage(script);
        const supported = catalog.languages.find((l) => l.code === r.language)?.providers.length;
        const same = r.language === studio.language || (r.language === "en-US" && studio.language.startsWith("en"));
        setSuggested(r.language && !same && supported && r.confidence >= 0.5 ? r.language : null);
      } catch {
        setSuggested(null);
      }
    }, 1200);
    return () => window.clearTimeout(t);
  }, [script, studio.auto_detect, studio.language, catalog.languages]);

  const setLanguage = (code: string) => {
    const lang = catalog.languages.find((l) => l.code === code);
    if (!lang) return;
    if (!lang.providers.includes(studio.provider)) {
      const next = catalog.providers.find((p) => lang.providers.includes(p.id) && p.installed) ?? catalog.providers.find((p) => lang.providers.includes(p.id));
      if (next) {
        toast("info", `${provider?.name ?? "This engine"} doesn't speak ${lang.name}, so VoiceCraft switched to ${next.name}.`);
        setStudio({ language: code, provider: next.id });
        return;
      }
    }
    setStudio({ language: code });
  };

  // Keep a valid voice selected for the current engine + language.
  useEffect(() => {
    if (!provider) return;
    const current = provider.voices.find((v) => v.id === studio.voices[provider.id]);
    if (current && current.languages.includes(studio.language)) return;
    const fallback = provider.voices.find((v) => v.language === studio.language) ?? provider.voices.find((v) => v.languages.includes(studio.language));
    if (fallback) setStudio({ voices: { ...studio.voices, [provider.id]: fallback.id } });
  }, [provider, studio.language, studio.voices, setStudio]);

  const buildBody = (mode: "original" | "natural", seed?: number | null): GenerateBody => ({
    script,
    language: studio.language,
    provider: studio.provider,
    voice: studio.voices[studio.provider],
    speed: studio.speed,
    emotion: studio.emotion,
    intensity: studio.intensity,
    narration_style: studio.narration_style,
    mode,
    pause_preset: studio.pause_preset,
    output_format: studio.output_format,
    mp3_bitrate: studio.mp3_bitrate,
    loudness_normalize: studio.loudness_normalize,
    trim_silence: studio.trim_silence,
    chunk_chars: studio.chunk_chars,
    pronunciations: studio.pronunciations,
    skip_bracketed: studio.skip_bracketed,
    seed: seed ?? null,
  });

  const validate = (): string | null => {
    if (!hasText) return "Please paste a script first.";
    if (catalog.error) return catalog.error;
    if (!provider) return "Choose a voice engine.";
    if (!provider.installed) return `${provider.name} is not set up yet. ${provider.install_hint}`;
    if (!provider.languages.includes(studio.language)) return `${provider.name} doesn't speak this language. Pick another language or engine.`;
    if (!voice || !voice.languages.includes(studio.language)) return "Choose a voice for this language.";
    return null;
  };

  const submit = async (mode: "original" | "natural", seed?: number | null) => {
    setReview(null);
    setSubmitting(true);
    try {
      const created = await api.generate(buildBody(mode, seed));
      setActiveJobId(created.id);
      window.setTimeout(() => document.getElementById("generation")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "The voiceover could not be started.");
    } finally {
      setSubmitting(false);
    }
  };

  const convert = async (seed?: number | null) => {
    const problem = validate();
    if (problem) return toast("error", problem);
    if (studio.mode === "natural") {
      setSubmitting(true);
      try {
        const prepared = await api.prepare({
          script,
          language: studio.language,
          mode: "natural",
          chunk_chars: studio.chunk_chars,
          pronunciations: studio.pronunciations,
          skip_bracketed: studio.skip_bracketed,
        });
        setSubmitting(false);
        if (prepared.changes.some((c) => c.kind !== "spacing")) return setReview(prepared);
      } catch (e) {
        setSubmitting(false);
        return toast("error", e instanceof ApiError ? e.message : "The script could not be prepared.");
      }
    }
    await submit(studio.mode, seed);
  };

  // Ctrl+Enter (Cmd+Enter on a Mac) converts, with the same checks as the button.
  const convertRef = useRef(convert);
  convertRef.current = convert;
  const canConvert = hasText && !submitting && !busy;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canConvert) {
        e.preventDefault();
        void convertRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canConvert]);

  const pendingSeed = useRef<number | null>(null);
  const noEngine = !catalog.loading && !catalog.error && catalog.providers.every((p) => !p.installed);
  const studioVoices = provider ? provider.voices.filter((v) => v.languages.includes(studio.language)).map((v) => ({ provider, voice: v })) : [];

  return (
    <div className="mx-auto w-full max-w-[1240px]">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3 border-b border-paper-line pb-5 dark:border-night-line">
        <div>
          <p className="text-sm font-medium text-ink-faint dark:text-white/50">Voiceover studio</p>
          <h1 className="mt-1 font-display text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[40px]">
            Paste it. Pick a voice. Download.
          </h1>
        </div>
        <p className="hint max-w-sm text-sm">Everything below runs on your own device. Nothing you type is uploaded.</p>
      </div>

      <ServerOffline />
      {BROWSER_MODE && (
        <div className="mb-6 rounded-2xl border border-violet-300/50 bg-violet-50/70 px-4 py-3 text-sm text-violet-900 dark:bg-violet-500/10 dark:text-violet-100">
          <b>Browser edition.</b> Two English voice engines run right here in your browser: Kokoro (US and UK, about 90 MB) and Supertonic (the
          most natural, about 260 MB), plus “Your voice”, which clones your own voice from a short recording (about 150 MB). Nothing to install, and your script never leaves this computer. Each model downloads once, the first time you use it. For Qwen3-TTS, Hindi and more languages, use the{" "}
          <a className="font-semibold underline" href="https://github.com/balajigullapalli/voicecraft-studio#4-install-and-run-windows-one-click" target="_blank" rel="noreferrer">
            free PC app
          </a>
          .
        </div>
      )}
      {noEngine && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-400/40 bg-amber-50 px-4 py-3 text-sm dark:bg-amber-500/10">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <span>
            No voice engine is set up yet. Close VoiceCraft, run <b>setup.bat</b>, choose Kokoro and/or Qwen3-TTS and let it download the models. Then start VoiceCraft again.
          </span>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <ScriptEditor />
          <SkippedCues />
          {job && activeJobId && (
            <div id="generation" className="scroll-mt-20">
              <GenerationPanel
                job={job}
                onCancel={async () => {
                  try {
                    await api.cancel(job.id);
                    toast("info", "Stopping after the current section…");
                  } catch (e) {
                    toast("error", e instanceof Error ? e.message : "Could not cancel.");
                  }
                }}
                onResume={async () => {
                  try {
                    await api.resume(job.id);
                    poll();
                  } catch (e) {
                    toast("error", e instanceof Error ? e.message : "Could not resume.");
                  }
                }}
                onRegenerateSection={async (i) => {
                  try {
                    await api.resume(job.id, i, true);
                    toast("info", `Regenerating section ${i + 1}, then rebuilding the MP3…`);
                    poll();
                  } catch (e) {
                    toast("error", e instanceof Error ? e.message : "Could not regenerate that section.");
                  }
                }}
                onRegenerate={(newSeed) => {
                  pendingSeed.current = newSeed ? null : job.seed;
                  void convert(pendingSeed.current);
                }}
                onChangeVoice={() => voicesRef.current?.scrollIntoView({ behavior: "smooth" })}
                onDismiss={() => setActiveJobId(null)}
              />
            </div>
          )}
          {studio.provider === POCKET_ID && <MyVoicePanel />}
          <AdvancedSettings />
        </div>

        <aside className="card flex flex-col gap-7 p-6 xl:sticky xl:top-6" aria-label="Voice settings">
          <Step n={1} title="Language" tip="Only languages that an installed engine can really speak can be chosen.">
            {catalog.loading && !catalog.languages.length ? (
              <div className="skeleton h-[52px]" />
            ) : (
              <LanguagePicker languages={catalog.languages} providers={catalog.providers} value={studio.language} providerId={studio.provider} onChange={setLanguage} />
            )}
            {suggested && (
              <button className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-left text-sm text-violet-800 dark:bg-violet-500/15 dark:text-violet-100" onClick={() => setLanguage(suggested)}>
                <Wand2 size={15} /> This script looks like {catalog.languages.find((l) => l.code === suggested)?.name}. Switch?
              </button>
            )}
          </Step>
          <Step n={2} title="Voice engine">
            <EnginePicker />
          </Step>
          <Step n={3} title="Voice">
            {voice ? (
              <div className="flex items-center gap-3 rounded-2xl border border-paper-line p-3 dark:border-night-line">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand font-bold text-white">{voice.name[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{voice.name}</span>
                  <span className="block truncate text-xs text-ink-faint dark:text-white/50">
                    {voice.personality} · {voice.gender === "female" ? "Female" : "Male"} · {voice.accent}
                  </span>
                </span>
                <button className="btn-ghost px-3" onClick={() => voicesRef.current?.scrollIntoView({ behavior: "smooth" })}>
                  Change
                </button>
              </div>
            ) : (
              <p className="hint">
                {studio.provider === POCKET_ID
                  ? "Add your voice in the “Your voice” panel: record or upload 15 to 30 seconds of yourself talking."
                  : `No voice available for this language in ${provider?.name ?? "this engine"}.`}
              </p>
            )}
          </Step>
          <Step n={4} title="Delivery">
            <NarrationControls />
          </Step>

          <div className="flex flex-col gap-2">
            <motion.button
              whileTap={hasText ? { scale: 0.98 } : undefined}
              onClick={() => {
                pendingSeed.current = null;
                void convert();
              }}
              disabled={!hasText || submitting || busy}
              aria-disabled={!hasText}
              data-testid="convert"
              className={cx(
                "btn min-h-[56px] w-full text-base",
                hasText && !busy ? "bg-brand text-white shadow-lift hover:brightness-110" : "cursor-not-allowed bg-ink/10 text-ink-faint shadow-none dark:bg-white/10 dark:text-white/40",
              )}
            >
              {submitting || busy ? <Loader2 size={18} className="animate-spin" /> : <ArrowRight size={18} />}
              {busy ? "Generating…" : submitting ? "Starting…" : "Convert to Voice"}
            </motion.button>
            <p className="hint text-center text-xs">
              {!hasText ? "Paste a script to enable conversion." : studio.mode === "natural" ? "You'll review any text changes first." : "Your exact script will be read."}
            </p>
          </div>
        </aside>
      </div>

      <section ref={voicesRef} className="mt-10 scroll-mt-6" aria-labelledby="voices-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="voices-title" className="font-display text-2xl font-semibold tracking-tight">
              Voices for {catalog.languages.find((l) => l.code === studio.language)?.name ?? studio.language}
            </h2>
            <p className="hint">Samples are generated live by {provider?.name ?? "the engine"} on your computer, so what you hear is what you get.</p>
          </div>
          <button className="btn-ghost" onClick={() => app.go("voices")}>
            Open full voice library
          </button>
        </div>
        {catalog.loading && !catalog.providers.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-52" />
            ))}
          </div>
        ) : (
          <VoiceGrid entries={studioVoices} language={studio.language} compact />
        )}
      </section>

      <ReviewChanges
        open={!!review}
        prepared={review}
        onClose={() => setReview(null)}
        onUseOriginal={() => void submit("original", pendingSeed.current)}
        onConfirm={() => void submit("natural", pendingSeed.current)}
      />
    </div>
  );
}
