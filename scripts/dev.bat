@echo off
rem Developer mode: API with auto-reload on :8000 and Vite hot-reload on :5173.
cd /d "%~dp0\.."
start "VoiceCraft API (dev)" cmd /k ""backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir backend --reload --port 8000"
start "VoiceCraft Web (dev)" cmd /k "cd frontend && npm run dev"
timeout /t 4 >nul
start "" http://localhost:5173
