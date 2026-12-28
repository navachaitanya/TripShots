@echo off
rem Starts TripShots, building it first if needed.   Usage: scripts\start.bat [demo]
setlocal
cd /d "%~dp0.."

set "FILE=compose.yaml"
if /i "%~1"=="demo" set "FILE=compose.demo.yaml"
if "%FILE%"=="compose.yaml" if not exist ".env.local" (
  echo No .env.local yet. Follow deploy\SETUP.md, or use the demo: scripts\start.bat demo
  exit /b 1
)

docker compose -f "%FILE%" up -d --wait || exit /b 1
if not defined TRIPSHOTS_PORT set "TRIPSHOTS_PORT=3100"
if not defined TRIPSHOTS_DEMO_PORT set "TRIPSHOTS_DEMO_PORT=3101"
if "%FILE%"=="compose.demo.yaml" set "TRIPSHOTS_PORT=%TRIPSHOTS_DEMO_PORT%"
echo TripShots is running: http://localhost:%TRIPSHOTS_PORT%/TripShots/
