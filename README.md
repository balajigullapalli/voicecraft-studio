# VoiceCraft Studio

**Turn a full YouTube script into a natural, expressive voiceover — privately, on your own Windows PC.**

Paste your script, pick a language, voice and delivery, click **Convert to Voice**, then listen and download a YouTube‑ready MP3.
Everything runs locally with open‑source models (**Qwen3‑TTS** and **Kokoro‑82M**). No cloud, no paid API keys, and after the
one‑time setup it works offline.

### Two ways to use it

| | **Browser edition** | **PC app** (full) |
|---|---|---|
| Open | https://balajigullapalli.github.io/voicecraft-studio/ | `setup.bat` once, then `start.bat` |
| Install | Nothing | Python, models (asks first) |
| Engines | Kokoro‑82M, Supertonic and Pocket TTS (clone your own voice) inside your browser (English) | Qwen3‑TTS + Kokoro‑82M |
| Languages | English (US, UK) | 12 languages incl. Hindi, Japanese, German, Korean… |
| Emotion / style control | – | ✓ (Qwen3‑TTS 1.7B) |
| First use | Downloads the chosen model into the browser cache (Kokoro ~90 MB, Supertonic ~260 MB) | Downloads models into `models\` |
| History | Until the tab is closed | Kept on disk (auto clean‑up) |

The browser edition is the same website with an in‑browser engine (`frontend/src/lib/browser/`). Your script never leaves
your device in either version.

> GitHub stores this source code and hosts the static browser edition. Model weights, generated audio, virtual environments and `node_modules`
> are never committed.

---

## 1. What it does

- **Large script editor** – no practical length limit, auto‑expands, full‑screen mode, Paste / Clear (with undo), live word &
  character count, narration‑time estimate, autosave.
- **Honest language list** – a language can only be chosen when an installed engine really speaks it. Unsupported ones
  (Telugu, Arabic, Indian‑English accent) are shown with an explanation. Optional automatic language detection.
- **Voice library** – voice cards with gender, language, accent, personality, description, **real generated samples**,
  favourites and search. Your last voice is remembered.
- **Delivery controls** that only appear when the engine can actually do them: speed, emotion (10 options), intensity,
  narration style, pauses. Pitch is hidden because neither engine supports it reliably.
- **Two script modes** – *Original* (your exact words) or *Natural Narration* (careful speech formatting: “$5.2M” → “5.2 million
  dollars”, “2026‑12‑03” → “December 3, 2026”, “e.g.” → “for example”…). Every change is shown for review before generating;
  your script is never silently rewritten.
- **Pronunciation dictionary** – e.g. `SAM Pro → Sam Pro`.
- **Long scripts** – sentence‑aware sectioning, one background job, same voice/settings/seed for every section, automatic
  retries, cancel, **resume** after a failure or restart, inspect/play/regenerate individual sections.
- **Real progress** – stage list, percentage = finished sections, time estimate only after real timing data exists.
- **Audio quality** – gentle silence trimming, click‑free joins, natural pauses, optional two‑pass EBU R128 loudness
  normalisation (−16 LUFS) with FFmpeg, 44.1 kHz MP3 at 128–320 kbps (192 default), optional WAV.
- **Player** – play/pause, real waveform, seek, volume, speed, restart; download MP3/WAV with names like
  `YouTube_Voiceover_English_US_Female_2026-12-03_101500.mp3`.
- **My Projects, Audio History, Settings** (defaults, theme, hardware and speed report), light/dark theme.

## 2. Technology

| Part | Stack |
|---|---|
| Website | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide icons |
| Server | Python 3.10–3.12, FastAPI, background worker thread, FFmpeg |
| Voices | Qwen3‑TTS 12Hz CustomVoice (1.7B or 0.6B) and Kokoro‑82M through a common provider interface |

One local process (`scripts/run_server.py`) serves both the API (`/api`) and the built website on
**http://127.0.0.1:8000**.

## 3. Requirements

- Windows 10/11 (64‑bit). Linux/macOS work with the manual steps in §5.
- ~10 GB free disk for everything (Kokoro alone: ~3 GB including PyTorch).
- Internet **only during setup**.
- Optional NVIDIA GPU for Qwen3‑TTS. See [docs/HARDWARE.md](docs/HARDWARE.md) for what to expect on your machine.

## 4. Install and run (Windows, one click)

1. Download or clone this repository.
2. Double‑click **`setup.bat`**. It:
   - checks for Python 3.10–3.12, FFmpeg and Node.js and offers to install missing ones with `winget` (asks first);
   - creates `backend\.venv` and installs the server;
   - detects an NVIDIA GPU and installs the matching PyTorch build (CUDA or CPU);
   - asks which engines to install (Kokoro recommended everywhere; Qwen3‑TTS recommended with an NVIDIA GPU);
   - shows the download size and **asks before downloading model weights** into `models\` (git‑ignored);
   - builds the website into `frontend\dist`.
3. Double‑click **`start.bat`** – the server starts in a minimised window and your browser opens the studio.
4. Double‑click **`stop.bat`** to shut it down cleanly (finished voiceovers are kept).

Check the real models end‑to‑end at any time:

```bat
backend\.venv\Scripts\python scripts\verify_install.py
```

It generates a short voiceover with each installed engine through the same pipeline the website uses, checks that the MP3 is
valid audio with `ffprobe`, and tells you where to listen to it.

## 5. Manual install (any OS)

```bash
python -m venv backend/.venv && source backend/.venv/bin/activate      # Windows: backend\.venv\Scripts\activate
pip install -r backend/requirements.txt
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128   # or /whl/cpu
pip install -r backend/requirements-kokoro.txt && python -m spacy download en_core_web_sm
pip install -r backend/requirements-qwen.txt          # optional
python scripts/download_models.py                      # asks before each download
(cd frontend && npm install && npm run build)
python scripts/run_server.py                           # then open http://127.0.0.1:8000
```

Developer mode with hot reload: `scripts\dev.bat` (API on :8000, Vite on :5173 with an `/api` proxy).

## 6. Configure the engines

Copy `.env.example` to `.env` (setup does this) and edit:

| Setting | Meaning |
|---|---|
| `TTS_PROVIDERS` | Engines to offer, e.g. `qwen3,kokoro` |
| `QWEN_MODEL_ID` | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` (emotion/style control) or `…-0.6B-CustomVoice` (smaller GPUs, no instructions) |
| `QWEN_DEVICE` / `KOKORO_DEVICE` | `auto` (GPU if present, else CPU), `cuda:0`, `cpu` |
| `QWEN_ATTN_IMPLEMENTATION` | `flash_attention_2` if you installed flash‑attn |
| `VOICECRAFT_OFFLINE` | `1` = never contact the internet while generating |
| `AUDIO_TTL_HOURS` | Auto‑delete generated audio after this many hours |
| `DEFAULT_CHUNK_CHARS`, `MAX_CHUNK_RETRIES` | Long‑script behaviour |

Hindi, Spanish, French, Italian and Portuguese in Kokoro need **eSpeak NG** (installer from
https://github.com/espeak-ng/espeak-ng/releases). Japanese/Chinese in Kokoro need `misaki[ja]` / `misaki[zh]` (setup offers them).

### Language support (verified against the model docs)

| Language | Qwen3‑TTS | Kokoro |
|---|:-:|:-:|
| English (US) | ✓ | ✓ |
| English (UK) | – | ✓ |
| English (India) | – | – |
| Hindi | – | ✓ |
| Telugu | – | – |
| Japanese, French, Spanish, Italian, Portuguese, Chinese | ✓ | ✓ (Portuguese = Brazilian) |
| German, Korean, Russian | ✓ | – |
| Arabic | – | – |

See [docs/RESEARCH.md](docs/RESEARCH.md) for sources, licenses and voices.

## 7. Deploying the “frontend”

This is a local application: `npm run build` produces `frontend/dist`, which the local server serves. There is nothing to
deploy to the internet, and the project intentionally does not support Vercel or cloud hosting.

## 8. GPU use

With an NVIDIA GPU, setup installs CUDA PyTorch and both engines use it automatically (`auto`). Without one, everything falls
back to the CPU: Kokoro stays fast; Qwen3‑TTS works but is very slow. The Settings page shows your hardware and the
measured speed of each engine once you have generated something.

## 9. Add a new voice engine

Implement `TTSProvider` (see `backend/app/providers/base.py`), register it in `providers/factory.py`, add its model files to
`models_registry.py`, and list it in `TTS_PROVIDERS`. The website reads languages, voices and capabilities from the API, so no
frontend change is needed. Full guide: [docs/ADDING_ENGINES.md](docs/ADDING_ENGINES.md).

## 10. Troubleshooting

See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md). Quick checks: `data\server.log`, the Settings page, and
`scripts\verify_install.py`.

## 11. Project layout

```
backend/    FastAPI app (api/, providers/, text/, audio/, jobs/), tests/, requirements*.txt
frontend/   React + TypeScript website
models/     downloaded weights (git-ignored)
data/       jobs, audio, logs (git-ignored)
scripts/    run_server, download_models, verify_install, dev.bat
docs/       API, hardware, troubleshooting, research, adding engines
setup.bat / start.bat / stop.bat
```

## 12. Testing

```bash
cd backend && pytest -q          # text prep, chunking, jobs, retries, resume, FFmpeg MP3/WAV, HTTP API
cd frontend && npm test          # Convert button behaviour, request payload, progress, offline server
```

GitHub Actions runs both on every push.

## License

Code: MIT (see `LICENSE`). Models keep their own licenses (Kokoro‑82M and Qwen3‑TTS: Apache‑2.0; some Kokoro voices require
dataset attribution; Supertonic, browser edition only: OpenRAIL‑M, which allows commercial use but forbids
harmful uses such as impersonation and deception; Pocket TTS by Kyutai, used for "Your voice": CC‑BY‑4.0,
and Kyutai forbids cloning anyone's voice without their explicit consent).
