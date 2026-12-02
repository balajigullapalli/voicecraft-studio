@echo off
setlocal EnableExtensions EnableDelayedExpansion
title VoiceCraft Studio - Stop
cd /d "%~dp0"

set "PORT=8000"
if exist ".env" for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="VOICECRAFT_PORT" set "PORT=%%B"
)
set "URL=http://127.0.0.1:%PORT%"

curl -s -o nul -m 3 -X POST "%URL%/api/admin/shutdown"
if errorlevel 1 (
  echo VoiceCraft does not seem to be running.
) else (
  echo Asking VoiceCraft to finish and close...
)

rem Wait up to 15 seconds for a clean exit, then make sure it is gone.
set /a tries=0
:wait
if not exist "data\server.pid" goto :done
set /a tries+=1
if !tries! geq 15 goto :force
timeout /t 1 /nobreak >nul
goto :wait

:force
set /p PID=<data\server.pid
echo Server did not close in time; stopping process !PID!.
taskkill /PID !PID! /T /F >nul 2>&1
del /q "data\server.pid" >nul 2>&1

:done
echo VoiceCraft Studio has stopped. Your finished voiceovers are kept in data\jobs.
timeout /t 3 >nul
exit /b 0
