import { Cpu, Download, FolderOpen, HardDrive, History, Pencil, Play, Trash2, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AudioPlayer } from "../components/AudioPlayer";
import { EmptyState, Field, PageHeader, Segmented, ServerOffline } from "../components/ui";
import { VoiceGrid } from "../components/VoiceGrid";
import { api, ApiError, BROWSER_MODE, Job } from "../lib/api";
import { formatClock, formatDate } from "../lib/format";
import { STYLES } from "../lib/options";
import { useApp } from "../state";

export function VoiceLibraryPage() {
  const { catalog } = useApp();
  const [engine, setEngine] = useState("all");
  const entries = catalog.providers
    .filter((p) => engine === "all" || p.id === engine)
    .flatMap((p) => p.voices.map((voice) => ({ provider: p, voice })));
  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader title="Voice Library" text="Every voice your installed engines offer. Play a real sample, mark favourites and pick the voice for your next video.">
        <Segmented
          label="Engine"
          value={engine}
          onChange={setEngine}
          options={[{ value: "all", label: "All engines" }, ...catalog.providers.map((p) => ({ value: p.id, label: p.name }))]}
        />
      </PageHeader>
      <ServerOffline />
      {catalog.loading && !entries.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton h-52" />
          ))}
        </div>
      ) : (
        <VoiceGrid entries={entries} showEngine />
      )}
    </div>
  );
}

export function ProjectsPage() {
  const { projects, openProject, renameProject, deleteProject, saveProject, script, toast, catalog } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const langName = (c: string) => catalog.languages.find((l) => l.code === c)?.name ?? c;
  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader title="My Projects" text="Scripts and their voice settings, saved on this computer.">
        <button
          className="btn-primary"
          disabled={!script.trim()}
          onClick={() => toast("success", `Saved “${saveProject(undefined, "new-" + Date.now()).name}”.`)}
        >
          Save current script as project
        </button>
      </PageHeader>
      {projects.length === 0 ? (
        <EmptyState icon={<FolderOpen />} title="No projects yet" text="Save a script from the Studio to reopen it later with the same voice and settings." />
      ) : (
        <ul className="flex flex-col gap-3">
          {projects.map((p) => (
            <li key={p.id} className="card flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                {editing === p.id ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (name.trim()) renameProject(p.id, name.trim());
                      setEditing(null);
                    }}
                  >
                    <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label="Project name" />
                    <button className="btn-primary">Save</button>
                  </form>
                ) : (
                  <>
                    <h3 className="truncate font-bold">{p.name}</h3>
                    <p className="hint truncate text-xs">
                      {langName(p.studio.language)} · {p.studio.voices[p.studio.provider]} · {p.script.trim().split(/\s+/).length.toLocaleString()} words · edited{" "}
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </p>
                  </>
                )}
              </div>
              <div className="flex gap-1">
                <button className="btn-ghost" onClick={() => openProject(p.id)}>
                  Open
                </button>
                <button
                  className="btn-icon"
                  aria-label={`Rename ${p.name}`}
                  onClick={() => {
                    setEditing(p.id);
                    setName(p.name);
                  }}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="btn-icon"
                  aria-label={`Delete ${p.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete the project “${p.name}”? This cannot be undone.`)) deleteProject(p.id);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function HistoryPage() {
  const { catalog, toast, setActiveJobId, go } = useApp();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setJobs((await api.jobs()).jobs);
    } catch (e) {
      setJobs([]);
      toast("error", e instanceof ApiError ? e.message : "Could not load your history.");
    }
  }, [toast]);
  useEffect(() => {
    void load();
  }, [load]);
  const langName = (c: string) => catalog.languages.find((l) => l.code === c)?.name ?? c;
  const engineName = (c: string) => catalog.providers.find((p) => p.id === c)?.name ?? c;

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader title="Audio History" text={BROWSER_MODE ? "Voiceovers made in this tab. Download the ones you want to keep: they disappear when you close or reload the page." : "Voiceovers made on this computer. Files are cleaned up automatically after a few days (change AUDIO_TTL_HOURS in .env)."} />
      <ServerOffline />
      {jobs === null ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState icon={<History />} title="Nothing here yet" text="Your generated voiceovers will appear here." action={<button className="btn-primary" onClick={() => go("studio")}>Go to the Studio</button>} />
      ) : (
        <ul className="flex flex-col gap-3">
          {jobs.map((j) => (
            <li key={j.id} className="card flex flex-col gap-4 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-bold">{j.outputs.mp3 ?? j.outputs.wav ?? `${j.voice_label} voiceover`}</h3>
                  <p className="hint text-xs">
                    {langName(j.config.language)} · {j.voice_label} · {engineName(j.config.provider)} · {formatDate(j.created_at)}
                    {j.duration_seconds ? ` · ${formatClock(j.duration_seconds)}` : ""}
                  </p>
                </div>
                <span
                  className={
                    j.status === "completed"
                      ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                      : "rounded-full bg-ink/5 px-2.5 py-1 text-xs font-bold dark:bg-white/10"
                  }
                >
                  {j.status}
                </span>
                <div className="flex gap-1">
                  {j.status === "completed" && (
                    <>
                      <button className="btn-icon" aria-label="Play" onClick={() => setPlaying((p) => (p === j.id ? null : j.id))}>
                        <Play size={16} />
                      </button>
                      {Object.keys(j.outputs).map((f) => (
                        <a key={f} className="btn-ghost px-3" href={api.audioUrl(j.id, f as "mp3" | "wav", true)} download>
                          <Download size={15} /> {f.toUpperCase()}
                        </a>
                      ))}
                    </>
                  )}
                  {j.status !== "completed" && (
                    <button
                      className="btn-ghost px-3"
                      onClick={() => {
                        setActiveJobId(j.id);
                        go("studio");
                      }}
                    >
                      Open
                    </button>
                  )}
                  <button
                    className="btn-icon"
                    aria-label="Delete"
                    onClick={async () => {
                      if (!window.confirm("Delete this voiceover and its audio files?")) return;
                      try {
                        await api.remove(j.id);
                        setJobs((list) => list?.filter((x) => x.id !== j.id) ?? null);
                      } catch (e) {
                        toast("error", e instanceof Error ? e.message : "Could not delete.");
                      }
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              {playing === j.id && <AudioPlayer src={api.audioUrl(j.id, j.outputs.mp3 ? "mp3" : "wav")} title={j.outputs.mp3 ?? "Voiceover"} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SettingsPage() {
  const { settings, setSettings, catalog, studio, setStudio, toast } = useApp();
  const hw = catalog.hardware;
  const provider = catalog.providers.find((p) => p.id === settings.defaultProvider);
  const apply = () => {
    setStudio({
      language: settings.defaultLanguage,
      provider: settings.defaultProvider,
      narration_style: settings.defaultStyle,
      output_format: settings.defaultFormat,
      ...(settings.defaultVoice ? { voices: { ...studio.voices, [settings.defaultProvider]: settings.defaultVoice } } : {}),
    });
    toast("success", "Defaults applied to the Studio.");
  };
  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader title="Settings" text="Defaults for new voiceovers, appearance, and what this computer can do." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card flex flex-col gap-6 p-6">
          <h2 className="text-lg font-bold">Defaults</h2>
          <Field label="Default language">
            <select className="input" value={settings.defaultLanguage} onChange={(e) => setSettings({ defaultLanguage: e.target.value })}>
              {catalog.languages
                .filter((l) => l.providers.length)
                .map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Default engine and voice">
            <div className="flex flex-col gap-2 sm:flex-row">
              <select className="input" value={settings.defaultProvider} onChange={(e) => setSettings({ defaultProvider: e.target.value, defaultVoice: "" })}>
                {catalog.providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select className="input" value={settings.defaultVoice} onChange={(e) => setSettings({ defaultVoice: e.target.value })}>
                <option value="">Last used voice</option>
                {provider?.voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} — {v.personality}
                  </option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="Default narration style">
            <select className="input" value={settings.defaultStyle} onChange={(e) => setSettings({ defaultStyle: e.target.value })}>
              {STYLES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Default audio format">
            <Segmented
              label="Default audio format"
              value={settings.defaultFormat}
              onChange={(v) => setSettings({ defaultFormat: v })}
              options={[
                { value: "mp3", label: "MP3" },
                { value: "wav", label: "WAV" },
                { value: "both", label: "Both" },
              ] as const}
            />
          </Field>
          <button className="btn-primary self-start" onClick={apply}>
            Apply defaults to the Studio now
          </button>
        </section>
        <div className="flex flex-col gap-6">
          <section className="card flex flex-col gap-4 p-6">
            <h2 className="text-lg font-bold">Appearance</h2>
            <Segmented
              label="Theme"
              value={settings.theme}
              onChange={(v) => setSettings({ theme: v })}
              options={[
                { value: "system", label: "Match my computer" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ] as const}
            />
          </section>
          <section className="card flex flex-col gap-4 p-6">
            <h2 className="text-lg font-bold">This computer</h2>
            {hw ? (
              <ul className="flex flex-col gap-2 text-sm">
                <li className="flex items-center gap-2">
                  <Cpu size={16} /> {hw.cpu_cores} CPU cores{hw.ram_gb ? ` · ${hw.ram_gb} GB RAM` : ""}
                </li>
                <li className="flex items-center gap-2">
                  <Zap size={16} /> {hw.gpu ? `${hw.gpu.name} · ${hw.gpu.vram_gb} GB VRAM` : "No NVIDIA GPU detected (CPU mode)"}
                </li>
                <li className="flex items-center gap-2">
                  <HardDrive size={16} /> {hw.os}
                </li>
              </ul>
            ) : (
              <div className="skeleton h-20" />
            )}
            <div className="flex flex-col gap-3">
              {catalog.providers.map((p) => (
                <div key={p.id} className="rounded-2xl border border-paper-line p-4 text-sm dark:border-night-line">
                  <div className="flex items-center justify-between gap-2">
                    <b>{p.name}</b>
                    <span className="text-xs text-ink-faint dark:text-white/50">{p.installed ? `Runs on ${p.device === "cpu" ? "CPU" : "GPU"}` : "Not set up"}</span>
                  </div>
                  {p.installed ? (
                    <p className="hint mt-1 text-xs">
                      {p.speed.label}: roughly {p.speed.minutes_for_10_min_audio} min to make 10 min of audio
                      {p.speed.measured ? " (measured on this computer)." : " (estimate; it updates after your first voiceover)."}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">{p.install_hint}</p>
                  )}
                  <p className="mt-1 text-xs text-ink-faint dark:text-white/50">
                    Models:{" "}
                    {p.models.filter((m) => m.required).map((m) => `${m.repo_id} (${m.downloaded ? "downloaded" : "missing"})`).join(", ")}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function AboutPage() {
  const { catalog } = useApp();
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader title="About VoiceCraft Studio" text="A private voiceover studio for YouTube creators. Your scripts and audio never leave this computer." />
      <section className="card flex flex-col gap-5 p-6 text-[15px] leading-relaxed">
        <p>
          VoiceCraft splits your script into sentence-aware sections, generates each one with the same voice and settings, cleans the joins, adds natural pauses,
          and encodes a YouTube-ready MP3 with FFmpeg.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {catalog.providers.map((p) => (
            <div key={p.id} className="rounded-2xl border border-paper-line p-4 dark:border-night-line">
              <h3 className="font-bold">{p.name}</h3>
              <p className="hint text-sm">{p.description}</p>
              <p className="mt-2 text-xs">
                License: {p.license} ·{" "}
                <a className="font-semibold text-violet-700 underline dark:text-violet-300" href={p.homepage} target="_blank" rel="noreferrer">
                  Project page
                </a>
              </p>
            </div>
          ))}
        </div>
        <p className="hint text-sm">
          Some Kokoro voices were trained on datasets that ask for attribution (for example the French SIWIS voice). If you publish videos with them, credit the
          dataset as described on the Kokoro model page. No paid APIs are used.
        </p>
      </section>
    </div>
  );
}
