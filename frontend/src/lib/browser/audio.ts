// Browser audio pipeline: same gentle processing as the PC app, without FFmpeg.
import { Mp3Encoder } from "@breezystack/lamejs";

export const PAUSES = { short: [0.06, 0.12, 0.45], natural: [0.08, 0.25, 0.75], long: [0.1, 0.4, 1.2] } as const;

export function pauseAfter(endsSentence: boolean, endsParagraph: boolean, preset: keyof typeof PAUSES) {
  const [inside, sentence, paragraph] = PAUSES[preset] ?? PAUSES.natural;
  return endsParagraph ? paragraph : endsSentence ? sentence : inside;
}

export function trimSilence(audio: Float32Array, sr: number, thresholdDb = -48, keepMs = 60): Float32Array {
  const threshold = 10 ** (thresholdDb / 20);
  const win = Math.max(1, Math.floor(sr * 0.01));
  let first = -1;
  let last = -1;
  for (let f = 0; f * win < audio.length; f++) {
    let max = 0;
    for (let i = f * win; i < Math.min(audio.length, (f + 1) * win); i++) max = Math.max(max, Math.abs(audio[i]));
    if (max > threshold) {
      if (first < 0) first = f;
      last = f;
    }
  }
  if (first < 0) return audio.subarray(0, 0);
  const keep = Math.floor((sr * keepMs) / 1000);
  return audio.slice(Math.max(0, first * win - keep), Math.min(audio.length, (last + 1) * win + keep));
}

export function fadeEdges(audio: Float32Array, sr: number, ms = 8): Float32Array {
  const n = Math.min(Math.floor((sr * ms) / 1000), Math.floor(audio.length / 2));
  const out = audio.slice();
  for (let i = 0; i < n; i++) {
    const g = i / n;
    out[i] *= g;
    out[out.length - 1 - i] *= g;
  }
  return out;
}

export function cleanSection(audio: Float32Array, sr: number, trim: boolean) {
  return fadeEdges(trim ? trimSilence(audio, sr) : audio, sr);
}

export function assemble(sections: { audio: Float32Array; pause: number }[], sr: number): Float32Array {
  const lead = Math.floor(sr * 0.15);
  const tail = Math.floor(sr * 0.3);
  let total = lead + tail;
  sections.forEach((s, i) => (total += s.audio.length + (i < sections.length - 1 ? Math.floor(sr * s.pause) : 0)));
  const out = new Float32Array(total);
  let pos = lead;
  sections.forEach((s, i) => {
    out.set(s.audio, pos);
    pos += s.audio.length + (i < sections.length - 1 ? Math.floor(sr * s.pause) : 0);
  });
  return out;
}

/** Gentle loudness levelling: aim for a speech RMS near YouTube levels, never above -1 dBFS peak. */
export function levelLoudness(audio: Float32Array, targetDb = -18): Float32Array {
  let sum = 0;
  let n = 0;
  let peak = 0;
  for (let i = 0; i < audio.length; i++) {
    const a = Math.abs(audio[i]);
    peak = Math.max(peak, a);
    if (a > 0.003) {
      sum += audio[i] * audio[i];
      n++;
    }
  }
  if (!n || !peak) return audio;
  const rms = Math.sqrt(sum / n);
  const gain = Math.min(10 ** (targetDb / 20) / rms, 10 ** (-1 / 20) / peak);
  const out = new Float32Array(audio.length);
  for (let i = 0; i < audio.length; i++) out[i] = audio[i] * gain;
  return out;
}

export function preventClipping(audio: Float32Array): Float32Array {
  let peak = 0;
  for (const a of audio) peak = Math.max(peak, Math.abs(a));
  if (peak <= 0.98) return audio;
  const g = 0.98 / peak;
  return audio.map((a) => a * g);
}

export async function resample(audio: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (from === to || audio.length === 0) return audio;
  const length = Math.ceil((audio.length * to) / from);
  const ctx = new OfflineAudioContext(1, length, to);
  const buffer = ctx.createBuffer(1, audio.length, from);
  buffer.copyToChannel(new Float32Array(audio), 0);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

function toInt16(audio: Float32Array): Int16Array {
  const out = new Int16Array(audio.length);
  for (let i = 0; i < audio.length; i++) {
    const s = Math.max(-1, Math.min(1, audio[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function encodeWav(audio: Float32Array, sr: number): Blob {
  const pcm = toInt16(audio);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: "audio/wav" });
}

/** MP3 encoding with LAME (yields to the page so it stays responsive). */
export async function encodeMp3(audio: Float32Array, sr: number, kbps: number, onProgress?: (f: number) => void): Promise<Blob> {
  const encoder = new Mp3Encoder(1, sr, kbps);
  const pcm = toInt16(audio);
  const parts: Uint8Array[] = [];
  const block = 1152 * 64;
  for (let i = 0; i < pcm.length; i += block) {
    const out = encoder.encodeBuffer(pcm.subarray(i, i + block));
    if (out.length) parts.push(new Uint8Array(out));
    onProgress?.(i / pcm.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  const end = encoder.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}
