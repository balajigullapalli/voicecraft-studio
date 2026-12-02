# Model research (December 2026)

## Qwen3‑TTS — primary engine
- Repo: https://github.com/QwenLM/Qwen3-TTS · Models: https://huggingface.co/collections/Qwen/qwen3-tts ·
  Paper: arXiv 2601.15621 (Jan 2026).
- License: Apache‑2.0 for models and tokenizers.
- Install: `pip install -U qwen-tts`; API `Qwen3TTSModel.from_pretrained(...)` then
  `generate_custom_voice(text, language, speaker, instruct=…)` → `(wavs, sr)`.
- Models: 1.7B‑CustomVoice (9 preset speakers + natural‑language **instruct** control), 0.6B‑CustomVoice (preset speakers,
  no instruct), 1.7B‑VoiceDesign, 1.7B/0.6B‑Base (voice cloning). VoiceCraft uses CustomVoice.
- Languages (exact strings): Chinese, English, Japanese, Korean, German, French, Russian, Portuguese, Spanish, Italian.
  No Hindi, Telugu or Arabic. Any speaker can speak any supported language; native language recommended.
- Speakers: Vivian, Serena, Uncle_Fu, Dylan, Eric (Chinese), Ryan, Aiden (English), Ono_Anna (Japanese), Sohee (Korean).
- Hardware: examples target CUDA + bfloat16; FlashAttention 2 optional.
- No native speed or pitch parameter → VoiceCraft maps speed/emotion/intensity/style into one fixed instruction per job and
  hides pitch.

## Kokoro‑82M — secondary engine
- Model: https://huggingface.co/hexgrad/Kokoro-82M · Code: https://github.com/hexgrad/kokoro (`pip install kokoro`).
- License: Apache‑2.0 (some voice datasets ask for CC‑BY attribution, e.g. French SIWIS).
- 24 kHz output, native `speed` parameter, runs well on CPU.
- Languages (`lang_code`): a = American English, b = British English, e = Spanish, f = French, h = Hindi, i = Italian,
  j = Japanese (`misaki[ja]`), p = Brazilian Portuguese, z = Mandarin (`misaki[zh]`). Non‑English use the espeak‑ng
  fallback.
- Voices have published quality grades (af_heart A, af_bella A‑, …); VoiceCraft lists voices graded D or better.

## Not supported yet (shown honestly in the UI)
- Telugu, Arabic, Indian‑English accent: no verified support in either engine. Telugu is the first planned addition
  (e.g. AI4Bharat Indic Parler‑TTS) via the provider interface.

## Why this design
- Long scripts: sentence‑aware sections, one fixed voice + instruction + seed per job → consistent narration; per‑section
  WAVs make retries, resume and single‑section regeneration cheap.
- Audio: trimming + short fades + controlled pauses, then FFmpeg two‑pass `loudnorm` (linear mode, −16 LUFS, −1.5 dBTP)
  and libmp3lame at 192 kbps by default — clean but not over‑processed.
