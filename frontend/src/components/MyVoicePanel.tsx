import { Check, Loader2, Mic, Play, Square, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { cx } from "../lib/format";
import { useApp } from "../state";

export const POCKET_ID = "pocket-web";
const MAX_RECORD = 30;

// Varied sounds and a natural rise and fall: a good cloning sample in about 20 seconds.
const READING =
  "Hi, it's me. Today I want to show you something quick and genuinely useful. " +
  "Grab a coffee, sit back, and let's walk through it together, step by step. " +
  "By the end, you'll know exactly what to do, and why it works so well.";

export function MyVoicePanel() {
  const { catalog, studio, selectVoice, reloadCatalog, toast } = useApp();
  const provider = catalog.providers.find((p) => p.id === POCKET_ID);
  const voices = provider?.voices ?? [];
  const selected = studio.voices[POCKET_ID];

  const [mode, setMode] = useState<"upload" | "record">(voices.length ? "upload" : "record");
  const [clip, setClip] = useState<Blob | null>(null);
  const [clipUrl, setClipUrl] = useState("");
  const [name, setName] = useState("My voice");
  const [gender, setGender] = useState<"female" | "male">("male");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => {
    window.clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
    player.current?.pause();
  }, []);

  const setClipBlob = (b: Blob | null) => {
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    setClip(b);
    setClipUrl(b ? URL.createObjectURL(b) : "");
  };

  const startRecording = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      toast("error", "The microphone is blocked. Allow microphone access for this site, or upload a recording instead.");
      return;
    }
    const parts: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      window.clearInterval(timer.current);
      setRecording(false);
      setClipBlob(new Blob(parts, { type: rec.mimeType || "audio/webm" }));
    };
    recorder.current = rec;
    setClipBlob(null);
    setElapsed(0);
    const started = Date.now();
    timer.current = window.setInterval(() => {
      const s = (Date.now() - started) / 1000;
      setElapsed(s);
      if (s >= MAX_RECORD && rec.state === "recording") rec.stop();
    }, 200);
    rec.start();
    setRecording(true);
  };

  // Lets visitors try cloning before recording themselves (a VoiceCraft-generated clip).
  const trySample = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/heart-demo.mp3`);
      setClipBlob(await res.blob());
      setName("Sample voice");
      setGender("female");
    } catch {
      toast("error", "The sample recording couldn't be loaded.");
    }
  };

  const create = async () => {
    if (!clip) return;
    setBusy(true);
    try {
      const v = await api.cloneVoice({ name, gender, audio: clip, consent });
      await reloadCatalog();
      selectVoice(POCKET_ID, v.id);
      toast("success", `“${v.name}” is ready. Convert your script to hear it. The first time also downloads the voice model (about 150 MB).`);
      setClipBlob(null);
      setConsent(false);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "The voice could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const playReference = async (id: string) => {
    player.current?.pause();
    const url = await api.referenceUrl(id);
    if (!url) return;
    player.current = new Audio(url);
    void player.current.play();
  };

  const remove = async (id: string, label: string) => {
    if (!window.confirm(`Delete “${label}” from this browser? This can't be undone.`)) return;
    await api.deleteVoice(POCKET_ID, id);
    await reloadCatalog();
    toast("info", `Deleted “${label}”.`);
  };

  return (
    <section className="card p-6" aria-labelledby="myvoice-title">
      <h2 id="myvoice-title" className="font-display text-xl font-semibold tracking-tight">
        Your voice
      </h2>
      <p className="hint mt-1">
        Upload or record 15 to 30 seconds of yourself talking. VoiceCraft clones the voice in this browser and reads your script with it. The
        recording is stored only on this device.
      </p>

      {voices.length > 0 && (
        <ul className="mt-5 divide-y divide-paper-line rounded-2xl border border-paper-line dark:divide-night-line dark:border-night-line">
          {voices.map((v) => (
            <li key={v.id} className="flex items-center gap-3 p-3">
              <button
                onClick={() => selectVoice(POCKET_ID, v.id)}
                className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full border", selected === v.id ? "border-clay-500 bg-clay-500 text-white" : "border-ink/30 dark:border-white/30")}
                aria-label={`Use ${v.name}`}
                aria-pressed={selected === v.id}
              >
                {selected === v.id && <Check size={14} />}
              </button>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{v.name}</span>
                <span className="block truncate text-xs text-ink-faint dark:text-white/50">{v.description}</span>
              </span>
              <button className="btn-ghost px-3" onClick={() => void playReference(v.id)} title="Play the original recording">
                <Play size={15} /> Original
              </button>
              <button className="btn-ghost px-3" onClick={() => void remove(v.id, v.name)} aria-label={`Delete ${v.name}`}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6">
        <div className="inline-flex rounded-xl border border-paper-line p-1 dark:border-night-line" role="tablist">
          {(["record", "upload"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cx("rounded-lg px-4 py-2 text-sm font-semibold", mode === m ? "bg-ink text-paper dark:bg-paper dark:text-ink" : "text-ink-soft dark:text-white/60")}
            >
              {m === "record" ? "Record now" : "Upload a file"}
            </button>
          ))}
        </div>

        {mode === "record" ? (
          <div className="mt-4">
            <p className="text-sm text-ink-soft dark:text-white/70">Read this aloud in the tone you want for your videos (or say anything you like):</p>
            <blockquote className="mt-2 rounded-xl bg-paper-card p-4 font-display text-[17px] leading-relaxed dark:bg-night-card">{READING}</blockquote>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {recording ? (
                <button className="btn bg-red-600 text-white hover:bg-red-700" onClick={() => recorder.current?.stop()}>
                  <Square size={16} /> Stop ({Math.floor(elapsed)}s)
                </button>
              ) : (
                <button className="btn bg-clay-500 text-white hover:bg-clay-600" onClick={() => void startRecording()}>
                  <Mic size={16} /> {clip ? "Record again" : "Start recording"}
                </button>
              )}
              {recording && (
                <span className="flex items-center gap-2 text-sm text-ink-soft dark:text-white/60">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" /> Recording… stops by itself at {MAX_RECORD}s
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <button className="btn-ghost" onClick={() => fileInput.current?.click()}>
              <Upload size={16} /> Choose an MP3, WAV or M4A
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
              className="hidden"
              onChange={(e) => {
                setClipBlob(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <p className="hint mt-2 text-xs">Only you talking: no music or other voices. The clearest 30 seconds is plenty.</p>
            <button className="mt-2 text-sm font-semibold text-clay-600 underline-offset-2 hover:underline dark:text-clay-300" onClick={() => void trySample()}>
              No recording handy? Try it with our sample clip
            </button>
          </div>
        )}

        {clip && (
          <div className="mt-5 space-y-4 rounded-2xl border border-paper-line p-4 dark:border-night-line">
            <audio controls src={clipUrl} className="w-full" />
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="block text-sm font-semibold">
                Name
                <input className="input mt-1 w-full" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="block text-sm font-semibold">
                Voice
                <select className="input mt-1 w-full" value={gender} onChange={(e) => setGender(e.target.value as "female" | "male")}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
            </div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#c65d3b]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                This is my own voice, or I have the speaker's permission to clone it. I won't use it to impersonate or mislead anyone.
              </span>
            </label>
            <button className="btn bg-ink text-paper hover:bg-ink/90 disabled:opacity-40 dark:bg-paper dark:text-ink" disabled={!consent || busy} onClick={() => void create()}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Create my voice
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
