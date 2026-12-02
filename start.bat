@echo off
setlocal EnableExtensions EnableDelayedExpansion
title VoiceCraft Studio
cd /d "%~dp0"

set "PORT=8000"
if exist ".env" for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="VOICECRAFT_PORT" set "PORT=%%B"
)
set "URL=http://127.0.0.1:%PORT%"

if not exist "backend\.venv\Scripts\python.exe" (
  echo VoiceCraft is not set up yet. Running setup.bat first...
  call setup.bat || exit /b 1
)
if not exist "frontend\dist\index.html" (
  echo [!] The website has not been built. Run setup.bat again.
  pause
  exit /b 1
)

rem Already running? Just open the browser.
curl -s -o nul -m 2 "%URL%/api/health" && (
  echo VoiceCraft is already running.
  start "" "%URL%"
  exit /b 0
)

if not exist data mkdir data
echo Starting VoiceCraft Studio on %URL% ...
start "VoiceCraft Server" /min cmd /c ""%cd%\backend\.venv\Scripts\python.exe" "%cd%\scripts\run_server.py" > "%cd%\data\server.log" 2>&1"

set /a tries=0
:wait
set /a tries+=1
curl -s -o nul -m 2 "%URL%/api/health" && goto :ready
if !tries! geq 90 (
  echo [!] The server did not start. See data\server.log and docs\TROUBLESHOOTING.md
  pause
  exit /b 1
)
timeout /t 1 /nobreak >nul
goto :wait

:ready
echo VoiceCraft Studio is running. Opening your browser...
echo Close it any time with stop.bat
start "" "%URL%"
exit /b 0
