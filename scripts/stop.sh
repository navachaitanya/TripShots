#!/usr/bin/env bash
# Stops TripShots. Photos stay in Google Drive.   Usage: scripts/stop.sh [demo]
set -euo pipefail
cd "$(dirname "$0")/.."

file=compose.yaml
if [[ "${1:-}" == demo ]]; then
  file=compose.demo.yaml
elif [[ ! -f .env.local ]]; then
  echo "No .env.local, so TripShots has not been started here." >&2
  exit 1
fi

docker compose -f "$file" down
echo "TripShots is stopped."
