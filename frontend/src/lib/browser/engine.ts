// Browser edition engine: same interface as the server API, but everything
// (script preparation, Kokoro speech, audio processing, MP3) runs in this tab.
import type { Api, Change, GenerateBody, Hardware, Job, Language, Provider, Section, Voice } from "../api";
import { ApiError } from "../errors";
import { assemble, cleanSection, encodeMp3, encodeWav, levelLoudness, pauseAfter, preventClipping, resample } from "./audio";
import { prepareReference, REF_SR, type StoredVoice, voiceStore } from "./myVoices";
import { detectLanguage, prepareScript } from "./text";

const KOKORO = "kokoro-web";
const SUPERTONIC = "supertonic-web";
const POCKET = "pocket-web";
const OUT_SR = 44100;
const MAX_CHUNK = 300;
const RETRIES = 2;

const v = (id: string, name: string, gender: "female" | "male", language: "en-US" | "en-GB", personality: string, description: string, quality: string | null): Voice => ({
  id, name, gender, language, accent: language === "en-US" ? "American" : "British", personality, description, quality, languages: [language],
});

// The voices kokoro-js ships (American and British English), with VoiceCraft's studio notes.
const KOKORO_VOICES: Voice[] = [
  v("af_heart", "Heart", "female", "en-US", "Warm and natural", "Kokoro's top-rated voice: warm, clear and relaxed.", "A"),
  v("af_bella", "Bella", "female", "en-US", "Bright and cheerful female voice", "Lively and upbeat; great for vlogs and intros.", "A-"),
  v("af_nicole", "Nicole", "female", "en-US", "Soft female narrator", "Soft, close and intimate delivery.", "B-"),
  v("af_kore", "Kore", "female", "en-US", "Professional narrator", "Even, composed and easy to follow.", "C+"),
  v("af_aoede", "Aoede", "female", "en-US", "Calm and relaxing", "Gentle pacing for calm explainers.", "C+"),
  v("af_sarah", "Sarah", "female", "en-US", "Conversational voice", "Casual, talking-to-a-friend tone.", "C+"),
  v("af_alloy", "Alloy", "female", "en-US", "Friendly storyteller", "Friendly and neutral.", "C"),
  v("af_nova", "Nova", "female", "en-US", "Energetic presenter", "Crisp and forward.", "C"),
  v("af_sky", "Sky", "female", "en-US", "Light and airy", "Light, youthful American voice.", "C-"),
  v("af_river", "River", "female", "en-US", "Calm and relaxing", "Relaxed, unhurried delivery.", "D"),
  v("af_jessica", "Jessica", "female", "en-US", "Conversational voice", "Casual and chatty.", "D"),
  v("am_fenrir", "Fenrir", "male", "en-US", "Deep cinematic male", "Strong, deep and dramatic.", "C+"),
  v("am_michael", "Michael", "male", "en-US", "Professional narrator", "Steady, trustworthy narrator.", "C+"),
  v("am_puck", "Puck", "male", "en-US", "Energetic presenter", "Playful and energetic.", "C+"),
  v("am_onyx", "Onyx", "male", "en-US", "Documentary narrator", "Low and measured.", "D"),
  v("am_echo", "Echo", "male", "en-US", "Conversational voice", "Plain, conversational.", "D"),
  v("am_eric", "Eric", "male", "en-US", "Mature professional voice", "Mature and businesslike.", "D"),
  v("am_liam", "Liam", "male", "en-US", "Friendly storyteller", "Young and friendly.", "D"),
  v("am_adam", "Adam", "male", "en-US", "Plain American male", "Plain delivery; the lowest-rated Kokoro voice, kept for variety.", "F+"),
  v("bf_emma", "Emma", "female", "en-GB", "Professional narrator", "Polished British narrator.", "B-"),
  v("bf_isabella", "Isabella", "female", "en-GB", "Warm and natural", "Warm British voice.", "C"),
  v("bf_alice", "Alice", "female", "en-GB", "Soft female narrator", "Soft British voice.", "D"),
  v("bf_lily", "Lily", "female", "en-GB", "Bright and cheerful female voice", "Light and bright.", "D"),
  v("bm_george", "George", "male", "en-GB", "Documentary narrator", "Classic British documentary tone.", "C"),
  v("bm_fable", "Fable", "male", "en-GB", "Friendly storyteller", "Storybook British voice.", "C"),
  v("bm_lewis", "Lewis", "male", "en-GB", "Deep cinematic male", "Deeper British voice.", "D+"),
  v("bm_daniel", "Daniel", "male", "en-GB", "Mature professional voice", "Measured British voice.", "D"),
];

// Supertonic's ten preset speakers. The model authors publish no descriptions,
// so we don't invent any: play a sample to hear each one.
const st = (id: string, name: string): Voice => ({
  id, name, gender: id.startsWith("F") ? "female" : "male", language: "en-US", accent: "English",
  personality: "Studio voice", description: `Supertonic preset ${id}. Very natural rhythm and intonation; play a sample to hear it.`,
  quality: null, languages: ["en-US"],
});
const SUPERTONIC_VOICES: Voice[] = [
  st("F1", "Sora"), st("F2", "Mila"), st("F3", "Nora"), st("F4", "Iris"), st("F5", "Lena"),
  st("M1", "Arlo"), st("M2", "Owen"), st("M3", "Theo"), st("M4", "Felix"), st("M5", "Jonah"),
];

// "Your voice" (Pocket TTS): voices the user cloned from their own recording, kept in this browser.
let myVoices: StoredVoice[] = [];
const toVoice = (m: StoredVoice): Voice => ({
  id: m.id, name: m.name, gender: m.gender, language: "en-US", accent: "Your recording",
  personality: "Cloned voice", description: `Cloned from your ${Math.round(m.audio.length / m.sampleRate)}-second recording. Stored only in this browser.`,
  quality: null, languages: ["en-US", "en-GB"],
});
const myVoicesLoaded = voiceStore.list().then((v) => {
  myVoices = v;
});

type EngineDef = {
  id: string; name: string; description: string; license: string; homepage: string; worker: string;
  sampleRate: number; repo: string; sizeGb: number; sizeLabel: string; purpose: string; languages: string[]; voices: Voice[];
  speed: boolean;
};
const ENGINES: EngineDef[] = [
  {
    id: SUPERTONIC, name: "Supertonic (in your browser)",
    description: "The most natural-sounding voices in the browser edition: smooth rhythm and intonation. Uses your graphics card when the browser allows it. First use downloads about 260 MB. English only.",
    license: "OpenRAIL-M", homepage: "https://huggingface.co/onnx-community/Supertonic-TTS-ONNX", worker: "supertonic-worker.js",
    sampleRate: 44100, repo: "onnx-community/Supertonic-TTS-ONNX", sizeGb: 0.26, sizeLabel: "about 260 MB", purpose: "Supertonic TTS in the browser",
    languages: ["en-US"], voices: SUPERTONIC_VOICES, speed: true,
  },
  {
    id: KOKORO, name: "Kokoro (in your browser)",
    description: "Runs inside this browser tab: nothing to install. First use downloads about 90 MB. English (US and UK) voices.",
    license: "Apache-2.0", homepage: "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX", worker: "kokoro-worker.js",
    sampleRate: 24000, repo: "onnx-community/Kokoro-82M-v1.0-ONNX", sizeGb: 0.09, sizeLabel: "about 90 MB", purpose: "Kokoro-82M (8-bit) in the browser",
    languages: ["en-US", "en-GB"], voices: KOKORO_VOICES, speed: true,
  },
  {
    id: POCKET, name: "Your voice (Pocket TTS)",
    description: "Reads your script in your own voice, cloned from a 5 to 30 second recording you upload or record here. Runs in this browser; your recording never leaves it. First use downloads about 150 MB. English only.",
    license: "CC-BY-4.0", homepage: "https://huggingface.co/kyutai/pocket-tts", worker: "",
    sampleRate: REF_SR, repo: "kyutai/pocket-tts (ONNX by KevinAHM, vlapky)", sizeGb: 0.15, sizeLabel: "about 150 MB", purpose: "Pocket TTS with voice cloning, in the browser",
    languages: ["en-US", "en-GB"], get voices() { return myVoices.map(toVoice); }, speed: false,
  },
];
const engineOf = (id: string) => ENGINES.find((e) => e.id === id);
const allVoices = () => ENGINES.flatMap((e) => e.voices);

const LANGS: [string, string, string][] = [
  ["en-US", "English (US)", "English"], ["en-GB", "English (UK)", "English"], ["en-IN", "English (India)", "English"],
  ["hi-IN", "Hindi", "हिन्दी"], ["te-IN", "Telugu", "తెలుగు"], ["ja-JP", "Japanese", "日本語"], ["de-DE", "German", "Deutsch"],
  ["fr-FR", "French", "Français"], ["es", "Spanish", "Español"], ["it-IT", "Italian", "Italiano"], ["pt", "Portuguese", "Português"],
  ["zh-CN", "Chinese (Mandarin)", "中文"], ["ko-KR", "Korean", "한국어"], ["ar", "Arabic", "العربية"], ["ru-RU", "Russian", "Русский"],
];
const PC_ONLY: Record<string, string> = {
  "hi-IN": "Kokoro (PC app)", "ja-JP": "Qwen3-TTS or Kokoro (PC app)", "de-DE": "Qwen3-TTS (PC app)", "fr-FR": "Qwen3-TTS or Kokoro (PC app)",
  es: "Qwen3-TTS or Kokoro (PC app)", "it-IT": "Qwen3-TTS or Kokoro (PC app)", pt: "Qwen3-TTS or Kokoro (PC app)",
  "zh-CN": "Qwen3-TTS or Kokoro (PC app)", "ko-KR": "Qwen3-TTS (PC app)", "ru-RU": "Qwen3-TTS (PC app)",
};

// ---------------------------------------------------------------- workers
type Result = { audio: Float32Array; sampleRate: number; seconds: number };
type Pending = { resolve: (v: Result) => void; reject: (e: Error) => void };
type ModelState = { status: Provider["status"]; loaded: number; total: number; error: string };
type EngineState = { worker: Worker | null; pending: Map<number, Pending>; model: ModelState; measured: { audio: number; compute: number } };

let nextId = 1;
const listeners = new Set<() => void>();
const states = new Map<string, EngineState>(
  ENGINES.map((e) => [e.id, { worker: null, pending: new Map(), model: { status: "not_loaded", loaded: 0, total: 0, error: "" }, measured: { audio: 0, compute: 0 } }]),
);
const stateOf = (id: string) => states.get(id)!;

function getWorker(def: EngineDef): Worker {
  const st = stateOf(def.id);
  if (st.worker) return st.worker;
  const worker = new Worker(`${import.meta.env.BASE_URL}${def.worker}`, { type: "module" });
  const { model, pending } = st;
  worker.onmessage = (e: MessageEvent) => {
    const d = e.data;
    if (d.type === "progress") {
      model.status = "loading";
      model.loaded = d.loaded;
      model.total = d.total;
      listeners.forEach((l) => l());
      return;
    }
    const p = pending.get(d.id);
    if (!p) return;
    pending.delete(d.id);
    if (d.type === "error") {
      if (model.status !== "ready") model.status = "error";
      model.error = d.message;
      p.reject(new Error(d.message));
    } else {
      model.status = "ready";
      p.resolve(d);
    }
  };
  worker.onerror = (e) => {
    model.status = "error";
    model.error = e.message || "The voice engine could not start in this browser.";
    pending.forEach((p) => p.reject(new Error(model.error)));
    pending.clear();
    st.worker = null;
  };
  st.worker = worker;
  return worker;
}

// ---------------------------------------------------------------- Pocket TTS (your voice)
type PocketLib = typeof import("pocket-tts-js");
type Pocket = InstanceType<PocketLib["PocketTTS"]>;
let pocket: Promise<Pocket> | null = null;
const pocketHandles = new Map<string, string>();
let pocketQueue: Promise<unknown> = Promise.resolve();

function getPocket(): Promise<Pocket> {
  if (!pocket) {
    const { model } = stateOf(POCKET);
    pocket = (async () => {
      const { PocketTTS } = await import("pocket-tts-js");
      const tts = new PocketTTS({ language: "english_2026-04", quantized: true, voiceCloning: true });
      const files = new Map<string, [number, number]>();
      await tts.load((info: unknown) => {
        const p = info as { label?: string; loaded?: number; total?: number };
        if (!p.label || !p.total) return;
        files.set(p.label, [p.loaded ?? 0, p.total]);
        let loaded = 0;
        let total = 0;
        for (const [l, t] of files.values()) {
          loaded += l;
          total += t;
        }
        model.status = "loading";
        model.loaded = loaded;
        model.total = total;
        listeners.forEach((l) => l());
      });
      return tts;
    })();
    pocket.catch((e) => {
      pocket = null;
      model.status = "error";
      model.error = e instanceof Error ? e.message : String(e);
    });
  }
  return pocket;
}

async function pocketVoice(tts: Pocket, id: string): Promise<string> {
  const known = pocketHandles.get(id);
  if (known) return known;
  const rec = myVoices.find((v) => v.id === id) ?? (await voiceStore.get(id));
  if (!rec) throw new Error("This cloned voice is no longer stored in this browser. Record or upload it again.");
  const handle = await tts.cloneVoice(rec.audio, { inputSampleRate: rec.sampleRate, name: rec.name });
  pocketHandles.set(id, handle);
  return handle;
}

/** Pocket TTS calls must not overlap (they share one streaming callback), so they run one at a time. */
function speakPocket(text: string, voice: string): Promise<Result> {
  const st = stateOf(POCKET);
  if (st.model.status === "not_loaded" || st.model.status === "error") st.model.status = "loading";
  const job = pocketQueue.then(async () => {
    const tts = await getPocket();
    const handle = await pocketVoice(tts, voice);
    const chunks: Float32Array[] = [];
    const started = performance.now();
    await tts.generate(text, { voice: handle, onChunk: (a: Float32Array) => chunks.push(new Float32Array(a)) });
    const audio = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) {
      audio.set(c, o);
      o += c.length;
    }
    if (!audio.length) throw new Error("Pocket TTS returned no audio for this section.");
    st.model.status = "ready";
    return { audio, sampleRate: tts.sampleRate, seconds: (performance.now() - started) / 1000 };
  });
  pocketQueue = job.catch(() => undefined);
  return job;
}

function speak(engine: string, text: string, voice: string, speed: number) {
  const def = engineOf(engine)!;
  const st = stateOf(engine);
  const pending: Promise<Result> = engine === POCKET ? speakPocket(text, voice) : new Promise<Result>((resolve, reject) => {
    const id = nextId++;
    st.pending.set(id, { resolve, reject });
    if (st.model.status === "not_loaded" || st.model.status === "error") st.model.status = "loading";
    getWorker(def).postMessage({ id, type: "speak", text, voice, speed, device: "wasm" });
  });
  return pending.then((r) => {
    st.measured.audio += r.audio.length / r.sampleRate;
    st.measured.compute += r.seconds;
    return r;
  });
}

function modelNote(engine: string): string {
  const { model } = stateOf(engine);
  if (model.status !== "loading") return "";
  if (model.total < 2e6) return "Loading the voice model in your browser…";
  const mb = (n: number) => Math.round(n / 1e6);
  return `Downloading the voice model to your browser (first time only): ${mb(model.loaded)} of ${mb(model.total)} MB`;
}

// ---------------------------------------------------------------- jobs
type Internal = Job & { body: GenerateBody; audio: Map<number, Float32Array>; compute: Map<number, number>; urls: Record<string, string>; sectionUrls: Map<number, string>; cancel: boolean; note?: string };
const jobs = new Map<string, Internal>();
const STAGES: Job["stage"][] = ["preparing", "splitting", "generating", "processing", "combining", "converting", "finalizing"];

function setStage(job: Internal, stage: Job["stage"]) {
  job.stage = stage;
  job.stage_index = STAGES.indexOf(stage) + 1;
}

function progress(job: Internal): Job["progress"] {
  const total = job.sections.length;
  const done = job.sections.filter((s) => s.status === "done").length;
  let eta: number | null = null;
  const timed = job.sections.filter((s) => s.status === "done" && job.compute.has(s.index));
  if (job.status === "running" && job.stage === "generating" && timed.length) {
    const perChar = timed.reduce((a, s) => a + (job.compute.get(s.index) ?? 0), 0) / Math.max(1, timed.reduce((a, s) => a + s.text.length, 0));
    eta = Math.round(perChar * job.sections.filter((s) => s.status !== "done").reduce((a, s) => a + s.text.length, 0) + 3);
  }
  return { sections_total: total, sections_done: done, percent: total ? Math.round((1000 * done) / total) / 10 : null, eta_seconds: eta };
}

function publicJob(job: Internal): Job {
  const { body: _b, audio: _a, compute: _c, urls: _u, sectionUrls: _s, cancel: _x, ...rest } = job;
  void _b; void _a; void _c; void _u; void _s; void _x;
  const note = job.status === "running" ? modelNote(job.body.provider) : "";
  return { ...rest, progress: progress(job), error: job.error || "", note, sections: job.sections.map((s) => ({ ...s })) } as Job;
}

function filename(body: GenerateBody, gender: string) {
  const lang = LANGS.find((l) => l[0] === body.language)?.[1] ?? body.language;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return ["YouTube_Voiceover", lang.replace(/[()]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, ""), gender ? gender[0].toUpperCase() + gender.slice(1) : "", stamp]
    .filter(Boolean)
    .join("_");
}

async function run(job: Internal) {
  const b = job.body;
  const SR = engineOf(b.provider)!.sampleRate;
  job.status = "running";
  job.started_at ??= Date.now() / 1000;
  job.error = "";
  try {
    if (!job.sections.length) {
      setStage(job, "preparing");
      const prepared = prepareScript(b.script, b.language, b.mode, Math.min(b.chunk_chars ?? MAX_CHUNK, 500), b.pronunciations, b.skip_bracketed);
      setStage(job, "splitting");
      if (!prepared.chunks.length) throw new Error("There is nothing to read aloud after preparing the script.");
      job.sections = prepared.chunks.map<Section & { ends_sentence?: boolean }>((c) => ({ ...c, status: "pending", attempts: 0, error: "", duration: 0 }));
    }
    setStage(job, "generating");
    for (const s of job.sections as (Section & { ends_sentence?: boolean })[]) {
      if (job.cancel) throw new Cancelled();
      if (s.status === "done" && job.audio.has(s.index)) continue;
      s.status = "generating";
      for (;;) {
        s.attempts += 1;
        try {
          const r = await speak(b.provider, s.text, b.voice, b.speed);
          const cleaned = cleanSection(r.audio, r.sampleRate, b.trim_silence);
          job.audio.set(s.index, cleaned);
          job.compute.set(s.index, r.seconds);
          const old = job.sectionUrls.get(s.index);
          if (old) URL.revokeObjectURL(old);
          job.sectionUrls.set(s.index, URL.createObjectURL(encodeWav(cleaned, r.sampleRate)));
          s.duration = Math.round((cleaned.length / r.sampleRate) * 100) / 100;
          s.status = "done";
          s.error = "";
          break;
        } catch (e) {
          if (s.attempts > RETRIES) {
            s.status = "failed";
            s.error = e instanceof Error ? e.message : String(e);
            throw new Error(`Section ${s.index + 1} failed after ${s.attempts} attempts: ${s.error}`);
          }
          if (job.cancel) throw new Cancelled();
        }
      }
    }
    setStage(job, "processing");
    const pieces = (job.sections as (Section & { ends_sentence?: boolean })[]).map((s) => ({
      audio: job.audio.get(s.index)!,
      pause: pauseAfter(s.ends_sentence ?? true, s.ends_paragraph, b.pause_preset),
    }));
    setStage(job, "combining");
    let master = preventClipping(assemble(pieces, SR));
    if (b.loudness_normalize) master = levelLoudness(master);
    if (job.cancel) throw new Cancelled();
    setStage(job, "converting");
    const hi = await resample(master, SR, OUT_SR);
    Object.values(job.urls).forEach((u) => URL.revokeObjectURL(u));
    job.urls = {};
    const base = filename(b, allVoices().find((x) => x.id === b.voice)?.gender ?? "");
    job.outputs = {};
    if (b.output_format !== "wav") {
      job.urls.mp3 = URL.createObjectURL(await encodeMp3(hi, OUT_SR, b.mp3_bitrate));
      job.outputs.mp3 = `${base}.mp3`;
    }
    if (b.output_format !== "mp3") {
      job.urls.wav = URL.createObjectURL(encodeWav(hi, OUT_SR));
      job.outputs.wav = `${base}.wav`;
    }
    setStage(job, "finalizing");
    job.duration_seconds = Math.round((master.length / SR) * 100) / 100;
    job.status = "completed";
    job.resumable = false;
  } catch (e) {
    if (e instanceof Cancelled) {
      job.status = "cancelled";
      job.resumable = job.sections.some((s) => s.status !== "done");
    } else {
      job.status = "failed";
      job.error = e instanceof Error ? e.message : String(e);
      job.resumable = job.sections.length > 0;
    }
  } finally {
    job.finished_at = Date.now() / 1000;
  }
}

class Cancelled extends Error {}

function provider(def: EngineDef): Provider {
  const { model, measured } = stateOf(def.id);
  const rtf = measured.compute > 0 && measured.audio > 5 ? measured.audio / measured.compute : null;
  const est = rtf ?? 1;
  return {
    id: def.id,
    name: def.name,
    description: def.description,
    license: def.license,
    homepage: def.homepage,
    installed: true,
    install_hint: "",
    status: model.status,
    detail: model.error,
    capabilities: { speed: def.speed, speed_method: "native", pitch: false, emotion: false, intensity: false, narration_style: false, auto_language: false, voice_cloning: def.id === POCKET, max_chunk_chars: MAX_CHUNK, sample_rate: def.sampleRate, requires_gpu: false },
    languages: def.languages,
    device: "cpu",
    speed: {
      device: "cpu",
      realtime_factor: Math.round(est * 100) / 100,
      measured: rtf !== null,
      label: rtf === null ? "Depends on your device" : est >= 1 ? "Real-time or faster" : "Slower than real-time",
      minutes_for_10_min_audio: Math.round((10 / est) * 10) / 10,
    },
    models: [{ repo_id: def.repo, approx_size_gb: def.sizeGb, purpose: def.purpose, required: true, downloaded: model.status === "ready" }],
    voices: def.voices,
  };
}

function hardware(): Hardware {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { os: navigator.platform || "Browser", cpu: "Browser", cpu_cores: navigator.hardwareConcurrency || 1, ram_gb: nav.deviceMemory ?? null, torch_installed: false, cuda: false, gpu: null };
}

const languages = (): Language[] =>
  LANGS.map(([code, name, native]) => ({
    code, name, native,
    providers: ENGINES.filter((e) => e.languages.includes(code)).map((e) => e.id),
    note: PC_ONLY[code] ? `Not in the browser edition. Available in the PC app with ${PC_ONLY[code]}.` : "No engine speaks this language yet.",
  }));

function getJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new ApiError("This voiceover was not found. Browser-edition voiceovers are kept only until you close or reload the tab.", 404);
  return j;
}

function validate(body: { language: string; provider: string; voice: string }) {
  const def = engineOf(body.provider);
  if (!def) throw new ApiError("This engine is only available in the PC app.", 404);
  const voice = def.voices.find((x) => x.id === body.voice);
  if (!def.languages.includes(body.language)) {
    throw new ApiError(def.id === SUPERTONIC ? "Supertonic speaks American English only. Use Kokoro for British English." : "The browser edition only speaks English (US and UK).", 422);
  }
  if (!voice || !voice.languages.includes(body.language)) throw new ApiError("Choose a voice for this language.", 422);
}

const previewCache = new Map<string, string>();

export const browserApi: Api = {
  health: async () => ({ status: "ok", ffmpeg: false, providers: Object.fromEntries(ENGINES.map((e) => [e.id, stateOf(e.id).model.status])) }),
  system: async () => {
    await myVoicesLoaded;
    return { hardware: hardware(), providers: ENGINES.map(provider), default_provider: KOKORO, models_dir: "browser cache", offline_ready: ENGINES.some((e) => stateOf(e.id).model.status === "ready") };
  },
  languages: async () => ({ languages: languages() }),
  voices: async () => {
    await myVoicesLoaded;
    return { providers: ENGINES.map(provider) };
  },
  cloneVoice: async (body: { name: string; gender: "female" | "male"; audio: Blob; consent: boolean }): Promise<Voice> => {
    if (!body.consent) throw new ApiError("Please confirm this is your voice or that you have the speaker's permission.", 422);
    let prepared;
    try {
      prepared = await prepareReference(body.audio);
    } catch (e) {
      throw new ApiError(e instanceof Error ? e.message : String(e), 422);
    }
    const rec: StoredVoice = {
      id: `my_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: body.name.trim().slice(0, 40) || "My voice",
      gender: body.gender,
      created: Date.now(),
      sampleRate: REF_SR,
      audio: prepared.audio,
    };
    try {
      await voiceStore.put(rec);
    } catch {
      throw new ApiError("This browser wouldn't let VoiceCraft store the voice (private browsing can block it).", 500);
    }
    myVoices = [...myVoices, rec];
    return { ...toVoice(rec), description: [toVoice(rec).description, prepared.warning].filter(Boolean).join(" ") };
  },
  deleteVoice: async (_provider: string, id: string): Promise<void> => {
    void _provider;
    await voiceStore.remove(id).catch(() => undefined);
    myVoices = myVoices.filter((v) => v.id !== id);
    pocketHandles.delete(id);
    [...previewCache.keys()].filter((k) => k.includes(`|${id}|`)).forEach((k) => previewCache.delete(k));
  },
  referenceUrl: async (id: string): Promise<string> => {
    const rec = myVoices.find((v) => v.id === id) ?? (await voiceStore.get(id));
    return rec ? URL.createObjectURL(encodeWav(rec.audio, rec.sampleRate)) : "";
  },
  detectLanguage: async (text) => detectLanguage(text),
  prepare: async (body) => {
    const p = prepareScript(body.script, body.language, body.mode, body.chunk_chars ?? MAX_CHUNK, body.pronunciations, body.skip_bracketed);
    const words = (p.text.match(/[\p{L}\p{N}]+/gu) ?? []).length;
    return { mode: body.mode, text: p.text, paragraph_count: p.paragraphs.length, chunks: p.chunks, changes: p.changes as Change[], characters: p.text.length, words };
  },
  generate: async (body) => {
    if (!body.script.trim()) throw new ApiError("Please paste a script before converting.", 422);
    validate(body);
    const voice = allVoices().find((x) => x.id === body.voice)!;
    const id = Math.random().toString(36).slice(2, 14);
    const job: Internal = {
      id, status: "queued", stage: "preparing", stage_index: 1, stages_total: 7,
      progress: { sections_total: 0, sections_done: 0, percent: null, eta_seconds: null },
      error: "", resumable: false, created_at: Date.now() / 1000, started_at: null, finished_at: null, duration_seconds: null,
      outputs: {}, voice_label: voice.name, seed: body.seed ?? 1,
      config: { ...body, script: undefined, language: body.language, provider: body.provider, voice: body.voice },
      sections: [], body, audio: new Map(), compute: new Map(), urls: {}, sectionUrls: new Map(), cancel: false,
    };
    jobs.set(id, job);
    void run(job);
    return publicJob(job);
  },
  jobs: async () => ({ jobs: [...jobs.values()].sort((a, b) => b.created_at - a.created_at).map(publicJob) }),
  job: async (id) => publicJob(getJob(id)),
  cancel: async (id) => {
    const j = getJob(id);
    j.cancel = true;
    return publicJob(j);
  },
  resume: async (id, section, _newSeed) => {
    void _newSeed;
    const j = getJob(id);
    if (j.status === "running" || j.status === "queued") throw new ApiError("This voiceover is still being generated.", 409);
    if (section !== undefined && section !== null) {
      const s = j.sections[section];
      if (!s) throw new ApiError("That section does not exist.", 409);
      s.status = "pending";
      s.attempts = 0;
      j.audio.delete(section);
    }
    j.sections.forEach((s) => {
      if (s.status === "failed" || s.status === "generating") Object.assign(s, { status: "pending", attempts: 0, error: "" });
    });
    Object.assign(j, { status: "queued", cancel: false, resumable: false, error: "", finished_at: null, outputs: {} });
    void run(j);
    return publicJob(j);
  },
  remove: async (id) => {
    const j = getJob(id);
    j.cancel = true;
    Object.values(j.urls).forEach((u) => URL.revokeObjectURL(u));
    j.sectionUrls.forEach((u) => URL.revokeObjectURL(u));
    jobs.delete(id);
  },
  preview: async (body) => {
    validate(body);
    const key = `${body.provider}|${body.voice}|${body.speed}`;
    const cached = previewCache.get(key);
    if (cached) return cached;
    const text = body.language === "en-GB"
      ? "Hello there. This is how your next video could sound: clear, calm, and easy to follow."
      : "Hi! This is how your next YouTube video could sound. Clear, warm, and ready to tell your story.";
    try {
      const r = await speak(body.provider, text, body.voice, body.speed);
      const url = URL.createObjectURL(encodeWav(cleanSection(r.audio, r.sampleRate, true), r.sampleRate));
      previewCache.set(key, url);
      return url;
    } catch (e) {
      throw new ApiError(`The preview could not be generated in this browser: ${e instanceof Error ? e.message : e}`, 500);
    }
  },
  audioUrl: (id, format = "mp3") => jobs.get(id)?.urls[format] ?? "",
  sectionUrl: (id, index) => jobs.get(id)?.sectionUrls.get(index) ?? "",
};

/** Subscribe to model-download progress (used for preview messages). */
export function onModelProgress(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
/** Whether an engine's model still has to be downloaded, and roughly how big it is. */
export function modelInfo(engine: string): { ready: boolean; size: string } {
  const def = engineOf(engine) ?? ENGINES[1];
  return { ready: stateOf(def.id).model.status === "ready", size: def.sizeLabel };
}
