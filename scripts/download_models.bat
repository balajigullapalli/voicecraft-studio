@echo off
cd /d "%~dp0\.."
"backend\.venv\Scripts\python.exe" scripts\download_models.py %*
pause
