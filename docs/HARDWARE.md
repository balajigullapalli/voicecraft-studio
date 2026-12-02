# Hardware & performance

VoiceCraft detects your hardware (`GET /api/system`, Settings page) and shows a speed estimate per engine. Estimates are
replaced by **measured** numbers as soon as you generate audio, so trust the Settings page over this table.

| Engine | Device | Memory | Starting estimate | Notes |
|---|---|---|---|---|
| Kokoro‑82M | CPU (4+ cores) | ~2 GB RAM | ~3× faster than real time | Great default on any PC |
| Kokoro‑82M | NVIDIA GPU | ~1 GB VRAM | much faster than real time | |
| Qwen3‑TTS 1.7B | NVIDIA GPU, 8 GB+ VRAM | ~6–8 GB VRAM | around real time | Emotion/style control |
| Qwen3‑TTS 0.6B | NVIDIA GPU, 4–6 GB VRAM | ~4 GB VRAM | faster than 1.7B | No instruction control |
| Qwen3‑TTS (any) | CPU only | 8–16 GB RAM | very slow (can be >10× slower than real time) | Works, but use Kokoro for long scripts |

Community guides report roughly 6–8 GB VRAM recommended for the 1.7B model and 4–6 GB for 0.6B; the official repo examples
target a CUDA GPU with bfloat16. These are guidance numbers, not guarantees.

Disk: PyTorch ~2–3 GB, Kokoro weights ~0.35 GB, Qwen3‑TTS 1.7B ~4.5 GB (+ tokenizer).

Costs: none beyond your own electricity. No paid APIs or hosting are involved.

Tips
- Out‑of‑memory on GPU → switch `QWEN_MODEL_ID` to the 0.6B model, lower the section size in Advanced settings, or close
  other GPU apps.
- `flash-attn` reduces VRAM for Qwen3‑TTS but is hard to build on Windows; it is optional.
