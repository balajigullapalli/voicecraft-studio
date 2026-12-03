// Runs Supertonic TTS (Supertone, OpenRAIL-M) inside the browser via Transformers.js.
// Same message protocol as kokoro-worker.js. Model files come from Hugging Face on
// first use (about 260 MB) and are then cached by the browser.

const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const MODEL_ID = "onnx-community/Supertonic-TTS-ONNX";
const VOICES_URL = `https://huggingface.co/${MODEL_ID}/resolve/main/voices/`;
// Denoising steps: more is cleaner but slower. 8 is a good balance on laptops.
const STEPS = 8;

let ttsPromise = null;

async function pickDevice() {
  try {
    if (self.navigator && self.navigator.gpu && (await self.navigator.gpu.requestAdapter())) return "webgpu";
  } catch {
    /* no WebGPU here */
  }
  return "wasm";
}

function load() {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      const { pipeline } = await import(TRANSFORMERS_URL);
      const files = new Map();
      const progress_callback = (p) => {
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
      };
      const device = await pickDevice();
      try {
        return await pipeline("text-to-speech", MODEL_ID, { device, progress_callback });
      } catch (err) {
        if (device !== "webgpu") throw err;
        // WebGPU can fail on some drivers: fall back to WASM.
        return await pipeline("text-to-speech", MODEL_ID, { device: "wasm", progress_callback });
      }
    })();
    ttsPromise.catch(() => {
      ttsPromise = null;
    });
  }
  return ttsPromise;
}

self.onmessage = async (event) => {
  const { id, type, text, voice, speed } = event.data;
  try {
    const tts = await load();
    if (type === "load") {
      self.postMessage({ id, type: "loaded" });
      return;
    }
    const started = performance.now();
    const result = await tts(text, {
      speaker_embeddings: `${VOICES_URL}${voice}.bin`,
      num_inference_steps: STEPS,
      speed: Math.min(1.25, Math.max(0.75, speed || 1)),
    });
    const copy = new Float32Array(result.audio);
    self.postMessage(
      { id, type: "audio", audio: copy, sampleRate: result.sampling_rate || 44100, seconds: (performance.now() - started) / 1000 },
      [copy.buffer],
    );
  } catch (err) {
    self.postMessage({ id, type: "error", message: String((err && err.message) || err) });
  }
};
