// Runs Kokoro-82M inside the browser (browser edition of VoiceCraft).
// Loaded as a module worker so heavy model work never freezes the page.
// Model files come from Hugging Face on first use and are then cached by the browser.

const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

let ttsPromise = null;

function load(device) {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const { KokoroTTS } = await import(KOKORO_URL);
      const files = new Map();
      const options = {
        dtype: device === "webgpu" ? "fp32" : "q8",
        device,
        progress_callback: (p) => {
          if (p && p.status === "progress" && p.total) {
            files.set(p.file, [p.loaded, p.total]);
            let loaded = 0;
            let total = 0;
            for (const [l, t] of files.values()) {
              loaded += l;
              total += t;
            }
            self.postMessage({ type: "progress", loaded, total });
          }
        },
      };
      try {
        return await KokoroTTS.from_pretrained(MODEL_ID, options);
      } catch (err) {
        if (device !== "webgpu") throw err;
        // WebGPU can fail on some drivers: fall back to WASM.
        return await KokoroTTS.from_pretrained(MODEL_ID, { ...options, dtype: "q8", device: "wasm" });
      }
    })();
    ttsPromise.catch(() => {
      ttsPromise = null;
    });
  }
  return ttsPromise;
}

self.onmessage = async (event) => {
  const { id, type, text, voice, speed, device } = event.data;
  try {
    const tts = await load(device || "wasm");
    if (type === "load") {
      self.postMessage({ id, type: "loaded" });
      return;
    }
    const started = performance.now();
    const result = await tts.generate(text, { voice, speed });
    const audio = result.audio || result.data;
    const sampleRate = result.sampling_rate || result.sampleRate || 24000;
    const copy = new Float32Array(audio);
    self.postMessage(
      { id, type: "audio", audio: copy, sampleRate, seconds: (performance.now() - started) / 1000 },
      [copy.buffer],
    );
  } catch (err) {
    self.postMessage({ id, type: "error", message: String((err && err.message) || err) });
  }
};
