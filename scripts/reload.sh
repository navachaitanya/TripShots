#!/usr/bin/env bash
# Rebuilds TripShots and restarts it with the current code and settings.   Usage: scripts/reload.sh [demo]
set -euo pipefail
cd "$(dirname "$0")/.."

file=compose.yaml
if [[ "${1:-}" == demo ]]; then
  file=compose.demo.yaml
elif [[ ! -f .env.local ]]; then
  echo "No .env.local yet. Follow deploy/SETUP.md, or use: scripts/reload.sh demo" >&2
  exit 1
fi

# Build first: if it fails, the running version stays up.
docker compose -f "$file" build
docker compose -f "$file" up -d --force-recreate --wait
echo "TripShots is reloaded."
