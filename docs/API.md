# Local REST API

Base URL `http://127.0.0.1:8000`. Interactive docs at `/docs` while the server runs. Errors are JSON:
`{"detail": "plain-English message"}`.

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Server, FFmpeg and engine status |
| `GET /api/system` | Hardware, engines (capabilities, device, speed estimate, model download state) |
| `GET /api/tts/languages` | Every language with the engines that support it (empty list + note if none) |
| `GET /api/tts/voices?provider=&language=` | Engines with their voices and capabilities |
| `POST /api/tts/detect-language` | `{text}` → `{language, confidence}` |
| `POST /api/tts/prepare` | Preview script preparation: text, sections, list of changes |
| `POST /api/tts/preview` | Real voice sample (MP3), cached |
| `POST /api/tts/generate` | Start a job → `202` with the job |
| `GET /api/tts/jobs` | All jobs, newest first |
| `GET /api/tts/jobs/{id}` | Status, stage (1–7), real progress, sections |
| `GET /api/tts/jobs/{id}/audio?format=mp3\|wav&download=true` | Final audio |
| `GET /api/tts/jobs/{id}/sections/{index}/audio` | One section (WAV) |
| `POST /api/tts/jobs/{id}/cancel` | Stop after the current section |
| `POST /api/tts/jobs/{id}/resume` | `{section?: int, new_seed?: bool}` resume failed/cancelled, or regenerate one section |
| `DELETE /api/tts/jobs/{id}` | Cancel if needed and delete files |

`POST /api/tts/generate` body:

```json
{
  "script": "…", "language": "en-US", "provider": "kokoro", "voice": "af_heart",
  "speed": 1.0, "emotion": "neutral", "intensity": "balanced", "narration_style": "natural",
  "mode": "original", "pause_preset": "natural", "output_format": "mp3", "mp3_bitrate": 192,
  "loudness_normalize": true, "trim_silence": true, "chunk_chars": null,
  "pronunciations": [{"term": "SAM Pro", "say_as": "Sam Pro"}], "skip_bracketed": true, "seed": null
}
```

Status codes: `202` started · `404` unknown engine/job · `409` not finished / still running · `422` invalid input
(empty script, unsupported language, unknown voice) · `503` engine not installed or model files missing.

Job stages: preparing → splitting → generating → processing → combining → converting → finalizing.
`progress.percent` = finished sections ÷ total; `eta_seconds` is `null` until at least one section has been timed.
