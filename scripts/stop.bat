@echo off
rem Stops TripShots. Photos stay in Google Drive.   Usage: scripts\stop.bat [demo]
setlocal
cd /d "%~dp0.."

set "FILE=compose.yaml"
if /i "%~1"=="demo" set "FILE=compose.demo.yaml"
if "%FILE%"=="compose.yaml" if not exist ".env.local" (
  echo No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\stop.bat demo
  exit /b 1
)

docker compose -f "%FILE%" down || exit /b 1
echo TripShots is stopped.
