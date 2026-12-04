// "Your voice": reference recordings the user uploads or records, kept only in this
// browser (IndexedDB), plus the audio clean-up that turns them into a good cloning sample.
import { resample } from "./audio";

export const REF_SR = 24000;
export const MIN_SECONDS = 5;
export const MAX_SECONDS = 30;

export type StoredVoice = {
  id: string;
  name: string;
  gender: "female" | "male";
  created: number;
  sampleRate: number;
  audio: Float32Array;
};

const DB = "voicecraft";
const STORE = "my-voices";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("This browser blocked local storage for voices."));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const voiceStore = {
  list: async (): Promise<StoredVoice[]> => {
    try {
      const all = await tx<StoredVoice[]>("readonly", (s) => s.getAll() as IDBRequest<StoredVoice[]>);
      return all.sort((a, b) => a.created - b.created);
    } catch {
      return [];
    }
  },
  get: (id: string) => tx<StoredVoice | undefined>("readonly", (s) => s.get(id) as IDBRequest<StoredVoice | undefined>),
  put: (v: StoredVoice) => tx("readwrite", (s) => s.put(v)),
  remove: (id: string) => tx("readwrite", (s) => s.delete(id)),
};

/**
 * Decode an uploaded or recorded clip and prepare it for cloning:
 * mono, 24 kHz, silence trimmed at both ends, at most 30 s, peak-levelled.
 * Throws a friendly error when the clip is unusable.
 */
export async function prepareReference(blob: Blob): Promise<{ audio: Float32Array; seconds: number; warning: string }> {
  const bytes = await blob.arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(bytes);
  } catch {
    throw new Error("This file couldn't be read as audio. Try an MP3, WAV or M4A file.");
  } finally {
    void ctx.close();
  }
  const mono = new Float32Array(decoded.length);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const ch = decoded.getChannelData(c);
    for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / decoded.numberOfChannels;
  }
  let audio = await resample(mono, decoded.sampleRate, REF_SR);

  // Trim silence at the start and end (20 ms windows), keeping a little breathing room.
  const win = Math.round(REF_SR * 0.02);
  let peak = 0;
  for (let i = 0; i < audio.length; i++) peak = Math.max(peak, Math.abs(audio[i]));
  if (peak < 0.01) throw new Error("This clip is almost silent. Record a little closer to the microphone.");
  const gate = peak * 0.06;
  const loud = (start: number) => {
    let m = 0;
    for (let i = start; i < Math.min(audio.length, start + win); i++) m = Math.max(m, Math.abs(audio[i]));
    return m > gate;
  };
  let a = 0;
  while (a < audio.length && !loud(a)) a += win;
  let b = audio.length;
  while (b > a && !loud(b - win)) b -= win;
  const pad = Math.round(REF_SR * 0.15);
  audio = audio.slice(Math.max(0, a - pad), Math.min(audio.length, b + pad));

  const seconds = audio.length / REF_SR;
  if (seconds < MIN_SECONDS) {
    throw new Error(`That's ${seconds.toFixed(1)} seconds of speech. Use at least ${MIN_SECONDS} seconds; 15 to 30 seconds works best.`);
  }
  let warning = "";
  if (seconds > MAX_SECONDS) {
    audio = audio.slice(0, MAX_SECONDS * REF_SR);
    warning = `Only the first ${MAX_SECONDS} seconds are used.`;
  }
  // Level to a consistent peak so quiet recordings clone as well as loud ones.
  let p = 0;
  for (let i = 0; i < audio.length; i++) p = Math.max(p, Math.abs(audio[i]));
  const gain = 0.9 / p;
  for (let i = 0; i < audio.length; i++) audio[i] *= gain;
  if (peak > 0.995) warning = [warning, "The recording looks clipped (too loud), which can make the cloned voice sound harsh."].filter(Boolean).join(" ");
  return { audio, seconds: Math.min(seconds, MAX_SECONDS), warning };
}
