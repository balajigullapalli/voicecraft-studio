// Typed client for the local VoiceCraft API. No keys or secrets live here.

export const API_BASE = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? "";

export type Capabilities = {
  speed: boolean;
  speed_method: "native" | "instruction" | "";
  pitch: boolean;
  emotion: boolean;
  intensity: boolean;
  narration_style: boolean;
  auto_language: boolean;
  voice_cloning: boolean;
  max_chunk_chars: number;
  sample_rate: number;
  requires_gpu: boolean;
};

export type Voice = {
  id: string;
  name: string;
  gender: "female" | "male";
  language: string;
  accent: string;
  personality: string;
  description: string;
  quality: string | null;
  languages: string[];
};

export type ModelFile = { repo_id: string; approx_size_gb: number; purpose: string; required: boolean; downloaded: boolean };

export type Provider = {
  id: string;
  name: string;
  description: string;
  license: string;
  homepage: string;
  installed: boolean;
  install_hint: string;
  status: "not_installed" | "not_loaded" | "loading" | "ready" | "error";
  detail: string;
  capabilities: Capabilities;
  languages: string[];
  device: string;
  speed: { device: string; realtime_factor: number; measured: boolean; label: string; minutes_for_10_min_audio: number };
  models: ModelFile[];
  voices: Voice[];
};

export type Language = { code: string; name: string; native: string; providers: string[]; note: string };

export type Hardware = {
  os: string;
  cpu: string;
  cpu_cores: number;
  ram_gb: number | null;
  torch_installed: boolean;
  cuda: boolean;
  gpu: { name: string; vram_gb: number } | null;
};

export type Change = { kind: string; before: string; after: string; count: number };
export type Prepared = {
  mode: string;
  text: string;
  paragraph_count: number;
  chunks: { index: number; text: string }[];
  changes: Change[];
  characters: number;
  words: number;
};

export type Section = {
  index: number;
  text: string;
  paragraph: number;
  ends_paragraph: boolean;
  ends_sentence?: boolean;
  status: "pending" | "generating" | "done" | "failed";
  attempts: number;
  error: string;
  duration: number;
};

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export type Job = {
  id: string;
  status: JobStatus;
  stage: "preparing" | "splitting" | "generating" | "processing" | "combining" | "converting" | "finalizing";
  stage_index: number;
  stages_total: number;
  progress: { sections_total: number; sections_done: number; percent: number | null; eta_seconds: number | null };
  error: string;
  resumable: boolean;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  duration_seconds: number | null;
  outputs: Partial<Record<"mp3" | "wav", string>>;
  voice_label: string;
  seed: number;
  note?: string; // browser edition: model download status
  config: Record<string, unknown> & { language: string; provider: string; voice: string };
  sections: Section[];
};

export type Pronunciation = { term: string; say_as: string; case_sensitive?: boolean };

export type GenerateBody = {
  script: string;
  language: string;
  provider: string;
  voice: string;
  speed: number;
  emotion: string;
  intensity: string;
  narration_style: string;
  mode: "original" | "natural";
  pause_preset: "short" | "natural" | "long";
  output_format: "mp3" | "wav" | "both";
  mp3_bitrate: number;
  loudness_normalize: boolean;
  trim_silence: boolean;
  chunk_chars: number | null;
  pronunciations: Pronunciation[];
  skip_bracketed: boolean;
  seed?: number | null;
};

export { ApiError } from "./errors";
import { ApiError } from "./errors";
import { browserApi } from "./browser/engine";

/** Browser edition (GitHub Pages): Kokoro runs inside the browser, no server needed. */
export const BROWSER_MODE = import.meta.env?.VITE_BROWSER_ONLY === "1";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(
      "Can't reach the VoiceCraft server on this computer. Make sure it is running (double-click start.bat) and try again.",
      0,
    );
  }
  if (!res.ok) {
    let message = `Something went wrong (error ${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const serverApi = {
  health: () => request<{ status: string; ffmpeg: boolean; providers: Record<string, string> }>("/api/health"),
  system: () =>
    request<{ hardware: Hardware; providers: Provider[]; default_provider: string; models_dir: string; offline_ready: boolean }>(
      "/api/system",
    ),
  languages: () => request<{ languages: Language[] }>("/api/tts/languages"),
  voices: () => request<{ providers: Provider[] }>("/api/tts/voices"),
  detectLanguage: (text: string) =>
    request<{ language: string | null; confidence: number }>("/api/tts/detect-language", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  prepare: (body: Pick<GenerateBody, "script" | "language" | "mode" | "chunk_chars" | "pronunciations" | "skip_bracketed">) =>
    request<Prepared>("/api/tts/prepare", { method: "POST", body: JSON.stringify(body) }),
  generate: (body: GenerateBody) => request<Job>("/api/tts/generate", { method: "POST", body: JSON.stringify(body) }),
  jobs: () => request<{ jobs: Job[] }>("/api/tts/jobs"),
  job: (id: string) => request<Job>(`/api/tts/jobs/${id}`),
  cancel: (id: string) => request<Job>(`/api/tts/jobs/${id}/cancel`, { method: "POST" }),
  resume: (id: string, section?: number, newSeed = false) =>
    request<Job>(`/api/tts/jobs/${id}/resume`, {
      method: "POST",
      body: JSON.stringify({ section: section ?? null, new_seed: newSeed }),
    }),
  remove: (id: string) => request<void>(`/api/tts/jobs/${id}`, { method: "DELETE" }),
  async preview(body: {
    language: string;
    provider: string;
    voice: string;
    speed: number;
    emotion: string;
    intensity: string;
    narration_style: string;
  }): Promise<string> {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/api/tts/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new ApiError("Can't reach the VoiceCraft server. Is it running?", 0);
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(typeof data.detail === "string" ? data.detail : "The preview could not be generated.", res.status);
    }
    return URL.createObjectURL(await res.blob());
  },
  // Voice cloning currently lives in the browser edition only.
  cloneVoice: async (_body: { name: string; gender: "female" | "male"; audio: Blob; consent: boolean }): Promise<Voice> => {
    void _body;
    throw new ApiError("Cloning your own voice is available in the browser edition for now.", 501);
  },
  deleteVoice: async (_provider: string, _id: string): Promise<void> => {
    void _provider;
    void _id;
    throw new ApiError("Cloned voices are only stored in the browser edition.", 501);
  },
  referenceUrl: async (_id: string): Promise<string> => {
    void _id;
    return "";
  },
  audioUrl: (id: string, format: "mp3" | "wav" = "mp3", download = false) =>
    `${API_BASE}/api/tts/jobs/${id}/audio?format=${format}${download ? "&download=true" : ""}`,
  sectionUrl: (id: string, index: number) => `${API_BASE}/api/tts/jobs/${id}/sections/${index}/audio`,
};

export type Api = typeof serverApi;
export const api: Api = BROWSER_MODE ? browserApi : serverApi;
