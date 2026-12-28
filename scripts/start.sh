#!/usr/bin/env bash
# Starts TripShots, building it first if needed.   Usage: scripts/start.sh [demo]
set -euo pipefail
cd "$(dirname "$0")/.."

file=compose.yaml url="http://localhost:${TRIPSHOTS_PORT:-3100}/TripShots/"
if [[ "${1:-}" == demo ]]; then
  file=compose.demo.yaml url="http://localhost:${TRIPSHOTS_DEMO_PORT:-3101}/TripShots/"
elif [[ ! -f .env.local ]]; then
  echo "No .env.local yet. Follow deploy/SETUP.md, or try the demo: scripts/start.sh demo" >&2
  exit 1
fi

docker compose -f "$file" up -d --wait
echo "TripShots is running: $url"
