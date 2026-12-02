# Adding a voice engine

Engines are plug‑ins behind one interface, so the website never needs engine‑specific code.

1. Create `backend/app/providers/my_provider.py`:

```python
class MyProvider(TTSProvider):
    id = "my-engine"; name = "My Engine"; license = "Apache-2.0"; homepage = "https://…"
    description = "One honest sentence for the engine picker."

    def get_capabilities(self):             # only claim what really works
        return Capabilities(speed=True, speed_method="native", max_chunk_chars=300, sample_rate=24000)
    def get_supported_languages(self):      # verified language codes from providers/languages.py
        return ["te-IN"]
    def get_available_voices(self, language=None):
        return [Voice("v1", "Name", "female", "te-IN", "Telugu", "Warm and natural", "…", None, ("te-IN",))]
    def is_installed(self):                 # cheap check: package + weights present
        ...
    def _load(self):                        # load weights once (local files only)
        ...
    def _synthesize(self, text, options):   # -> (float32 mono numpy array, sample_rate)
        ...
```

2. Register it in `providers/factory.py` (`REGISTRY`) and add its weights to `models_registry.downloads_for()` so
   `download_models.py` can fetch them (after asking).
3. Add its id to `TTS_PROVIDERS` in `.env`.
4. New language? Add one `Language(...)` line to `providers/languages.py` and a preview sentence to `text/samples.py`.

The job pipeline (chunking, retries, resume, pauses, loudness, MP3) works for any provider automatically.

Candidate for Telugu and more Indian languages: AI4Bharat's Indic Parler‑TTS (check its current license and hardware needs
before integrating).
