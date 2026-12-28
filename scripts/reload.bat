@echo off
rem Rebuilds TripShots and restarts it with the current code and settings.   Usage: scripts\reload.bat [demo]
setlocal
cd /d "%~dp0.."

set "FILE=compose.yaml"
if /i "%~1"=="demo" set "FILE=compose.demo.yaml"
if "%FILE%"=="compose.yaml" if not exist ".env.local" (
  echo No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\reload.bat demo
  exit /b 1
)

docker compose -f "%FILE%" build || exit /b 1
docker compose -f "%FILE%" up -d --force-recreate --wait || exit /b 1
echo TripShots is reloaded.
