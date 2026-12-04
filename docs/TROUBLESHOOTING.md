# Troubleshooting

First look at **`data\server.log`**, the **Settings** page and run
`backend\.venv\Scripts\python scripts\verify_install.py`.

| Problem | Fix |
|---|---|
| `setup.bat` says Python not found | Install Python 3.12 (setup can do it with winget), close the window, run setup again. Python 3.13+ is not yet supported by PyTorch builds used here. |
| `winget` is not recognised | Install “App Installer” from the Microsoft Store, or install Python/FFmpeg/Node manually. |
| “Can't reach the VoiceCraft server” in the website | The server is not running: double‑click `start.bat`. If it still fails, read `data\server.log`. |
| Port 8000 already in use | Set `VOICECRAFT_PORT=8010` in `.env` and start again. |
| Engine shows “Not set up” | Run `setup.bat` again and choose that engine, or run `scripts\download_models.bat` if only the model files are missing. |
| “model files are not downloaded yet” | `scripts\download_models.bat` (needs internet once). |
| Generation fails while offline on first use | Some files were not cached. Temporarily set `VOICECRAFT_OFFLINE=0` in `.env`, generate once, then set it back to `1`. |
| Hindi/Spanish/French/Italian/Portuguese fail in Kokoro | Install eSpeak NG from https://github.com/espeak-ng/espeak-ng/releases and restart. |
| Japanese/Chinese fail in Kokoro | `backend\.venv\Scripts\pip install "misaki[ja]" "misaki[zh]"` |
| Qwen3‑TTS: “no CUDA GPU was found” | Set `QWEN_DEVICE=auto` (CPU fallback), or reinstall CUDA PyTorch: `pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128` inside the venv. Update your NVIDIA driver. |
| GPU out of memory | Use `Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice`, smaller section size, or Kokoro. |
| “FFmpeg was not found” | Install FFmpeg (`winget install Gyan.FFmpeg`), reopen the window, or set `FFMPEG_BINARY` to the full path of `ffmpeg.exe`. |
| Voice reads a visual note (motion graphic, on-screen text, B‑roll…) | Keep “Skip visual and production cues” on (Advanced settings). Start cue lines with a label such as `Visual:`, `Motion graphic:`, `On-screen text:`, `B-roll:` or `SFX:`, or put them in [square brackets]. The list under the script shows everything that will be skipped. |
| A word is mispronounced | Add it to the pronunciation dictionary in Advanced settings. |
| One section sounds off | Open “Inspect sections” under the result and regenerate just that section. |
| VoiceCraft closed mid‑generation | Open Audio History → the job → **Resume**; finished sections are reused. |
| `stop.bat` didn't stop it | It force‑stops after 15 s. You can also close the minimised “VoiceCraft Server” window. |
| Website looks outdated after an update | Run `setup.bat` again to rebuild the website. |
