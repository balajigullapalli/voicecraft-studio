@echo off
setlocal EnableExtensions EnableDelayedExpansion
title VoiceCraft Studio - Setup
cd /d "%~dp0"

echo.
echo  ============================================================
echo    VoiceCraft Studio - one-time setup
echo  ============================================================
echo   This installs everything into this folder:
echo     backend\.venv      Python packages
echo     frontend\dist      the website
echo     models\            voice models (asks before downloading)
echo   Nothing is installed system-wide unless you agree below.
echo.

rem ---------- 1. Python ----------------------------------------------------
set "PY="
for %%V in (3.12 3.11 3.10) do (
  if not defined PY (
    py -%%V -c "import sys" >nul 2>&1 && set "PY=py -%%V"
  )
)
if not defined PY (
  python -c "import sys; raise SystemExit(0 if (3,10)<=sys.version_info[:2]<=(3,12) else 1)" >nul 2>&1 && set "PY=python"
)
if not defined PY (
  echo [!] Python 3.10 - 3.12 was not found. Python 3.12 is recommended.
  call :ask "    Install Python 3.12 now with winget?" Y
  if !errorlevel! equ 1 (
    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    echo     Close this window and run setup.bat again so Windows picks up Python.
  ) else (
    echo     Install it from https://www.python.org/downloads/ and run setup.bat again.
  )
  goto :fail
)
echo [ok] Using Python: %PY%

rem ---------- 2. FFmpeg ----------------------------------------------------
where ffmpeg >nul 2>&1
if errorlevel 1 (
  echo [!] FFmpeg was not found. It is needed to make MP3 files.
  call :ask "    Install FFmpeg now with winget?" Y
  if !errorlevel! equ 1 (
    winget install -e --id Gyan.FFmpeg --accept-package-agreements --accept-source-agreements
    echo     FFmpeg installed. It will be found after you reopen this window.
  ) else (
    echo     Install FFmpeg yourself and add it to PATH, or set FFMPEG_BINARY in .env.
  )
) else (
  echo [ok] FFmpeg found
)

rem ---------- 3. Node.js (only needed to build the website) ----------------
where node >nul 2>&1
if errorlevel 1 (
  echo [!] Node.js was not found. It is only needed once, to build the website.
  call :ask "    Install Node.js LTS now with winget?" Y
  if !errorlevel! equ 1 (
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    echo     Close this window and run setup.bat again so Windows picks up Node.js.
    goto :fail
  )
  echo     Install Node.js 18+ from https://nodejs.org and run setup.bat again.
  goto :fail
)
echo [ok] Node.js found

rem ---------- 4. Settings file ---------------------------------------------
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo [ok] Created .env from .env.example
)

rem ---------- 5. Python environment ----------------------------------------
if not exist "backend\.venv\Scripts\python.exe" (
  echo [..] Creating Python environment in backend\.venv
  %PY% -m venv backend\.venv || goto :fail
)
set "VPY=%cd%\backend\.venv\Scripts\python.exe"
"%VPY%" -m pip install --upgrade pip wheel >nul
echo [..] Installing the web server
"%VPY%" -m pip install -r backend\requirements.txt || goto :fail

rem ---------- 6. Hardware detection & PyTorch --------------------------------
set "HAS_GPU=0"
nvidia-smi >nul 2>&1 && set "HAS_GPU=1"
if "%HAS_GPU%"=="1" (
  echo [ok] NVIDIA GPU detected:
  nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
  set "TORCH_INDEX=https://download.pytorch.org/whl/cu128"
) else (
  echo [i] No NVIDIA GPU detected. Voices will run on the CPU.
  echo     Kokoro is fast on CPU. Qwen3-TTS works on CPU but is very slow.
  set "TORCH_INDEX=https://download.pytorch.org/whl/cpu"
)

rem ---------- 7. Choose voice engines ----------------------------------------
echo.
call :ask "Install Kokoro-82M? Fast, ~0.35 GB, English/Hindi/Spanish/French/Italian/Portuguese/Japanese/Chinese" Y
set "WANT_KOKORO=!errorlevel!"
if "%HAS_GPU%"=="1" (
  call :ask "Install Qwen3-TTS? Most natural and expressive, ~5 GB, 10 languages, uses your GPU" Y
) else (
  call :ask "Install Qwen3-TTS anyway? About 5 GB and VERY slow without an NVIDIA GPU" N
)
set "WANT_QWEN=!errorlevel!"

if "%WANT_KOKORO%%WANT_QWEN%"=="00" (
  echo [!] No voice engine selected. You can run setup.bat again at any time.
  goto :website
)

echo [..] Installing PyTorch from %TORCH_INDEX% - this is a large download
"%VPY%" -m pip install torch torchaudio --index-url %TORCH_INDEX% || goto :fail

if "%WANT_KOKORO%"=="1" (
  echo [..] Installing Kokoro
  "%VPY%" -m pip install -r backend\requirements-kokoro.txt || goto :fail
  "%VPY%" -m spacy download en_core_web_sm >nul 2>&1
  call :ask "    Add Japanese and Chinese support for Kokoro? extra ~0.5 GB" N
  if !errorlevel! equ 1 "%VPY%" -m pip install "misaki[ja]" "misaki[zh]"
  where espeak-ng >nul 2>&1
  if errorlevel 1 (
    echo [i] Hindi, Spanish, French, Italian and Portuguese need eSpeak NG.
    echo     Download the .msi from https://github.com/espeak-ng/espeak-ng/releases
    echo     install it, then restart VoiceCraft. English works without it.
  )
)
if "%WANT_QWEN%"=="1" (
  echo [..] Installing Qwen3-TTS
  "%VPY%" -m pip install -r backend\requirements-qwen.txt || goto :fail
)

rem ---------- 8. Download model weights (asks first) ------------------------
echo.
"%VPY%" scripts\download_models.py

:website
rem ---------- 9. Build the website -------------------------------------------
echo.
echo [..] Building the website
pushd frontend
if exist package-lock.json (call npm ci) else (call npm install)
if errorlevel 1 (popd & goto :fail)
call npm run build
if errorlevel 1 (popd & goto :fail)
popd

echo.
echo  ============================================================
echo    Setup finished.
echo    Double-click start.bat to open VoiceCraft Studio.
echo    Optional check with the real models:
echo      backend\.venv\Scripts\python scripts\verify_install.py
echo  ============================================================
pause
exit /b 0

:fail
echo.
echo  Setup did not finish. Read the message above, fix it, and run setup.bat again.
echo  See docs\TROUBLESHOOTING.md for help.
pause
exit /b 1

rem ---------- helper: ask "question" defaultY/N  -> errorlevel 1 = yes, 0 = no
:ask
choice /c YN /d %2 /t 600 /m "%~1"
if errorlevel 2 exit /b 0
exit /b 1
