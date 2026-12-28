#!/usr/bin/env bash
# Sets up, updates and runs TripShots on the server. Run it from the cloned repository:
#
#   bash setup-deploy-run.sh                               first time, and for every update
#   bash setup-deploy-run.sh --domain www.example.com      also connects nginx (needed once)
#   bash setup-deploy-run.sh --no-pull                     deploys the code as it is now
#   bash setup-deploy-run.sh --now                         does not wait for people who are busy
#
# It pulls the newest code, builds the image, restarts the container and checks that it works.
# Before the restart it waits, at most 20 minutes, until nobody uploads, downloads or plays a video.
# If the new version does not start, the previous one is put back.
set -euo pipefail

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nError: %s\n' "$*" >&2; exit 1; }

DOCKER=(docker)
DOMAIN=""
PULL=yes
WAIT=yes
MAX_WAIT=${TRIPSHOTS_MAX_WAIT:-1200}

install_docker() {
  command -v docker >/dev/null && docker compose version >/dev/null 2>&1 && return
  [[ -r /etc/os-release ]] || die "Install Docker with the Compose plugin, then run this again."
  # shellcheck disable=SC1091
  . /etc/os-release
  case "$ID" in
    ol|rhel|centos|rocky|almalinux) ;;
    *) die "Install Docker with the Compose plugin for ${PRETTY_NAME:-this system}, then run this again: https://docs.docker.com/engine/install/" ;;
  esac
  say "Installing Docker"
  sudo dnf -y install dnf-plugins-core
  sudo dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
  sudo dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin ||
    die "Docker could not be installed. If the messages above mention podman or runc, those packages conflict with Docker: check that nothing uses them, remove them, and run this again."
}

connect_docker() {
  if docker info >/dev/null 2>&1; then return; fi
  if command -v systemctl >/dev/null; then sudo systemctl enable --now docker; fi
  if docker info >/dev/null 2>&1; then return; fi
  DOCKER=(sudo docker)
  "${DOCKER[@]}" info >/dev/null || die "Docker is not running."
}

pull_code() {
  [[ "$PULL" == yes ]] || return 0
  git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "Not a git clone, so the code here is used as it is."; return 0; }
  say "Getting the newest code"
  local before
  before=$(git rev-parse HEAD)
  git pull --ff-only || die "The newest code could not be pulled. If files were changed on this server, 'git status' lists them."
  # Continue with the new version of this script if it was updated.
  if [[ "$(git rev-parse HEAD)" != "$before" ]]; then exec bash "$PWD/setup-deploy-run.sh" --no-pull $([[ "$WAIT" == yes ]] || echo --now) ${DOMAIN:+--domain "$DOMAIN"}; fi
}

setting() { sed -n "s/^$1=//p" .env.local | tail -n 1 | tr -d '\r'; }

save_setting() {
  local key=$1 value=$2 temp
  temp=$(mktemp .env.local.XXXXXX)
  grep -v "^$key=" .env.local > "$temp" || true
  printf '%s=%s\n' "$key" "$value" >> "$temp"
  mv "$temp" .env.local
}

check_settings() {
  umask 077
  [[ -f .env.local ]] || cp .env.example .env.local
  chmod 600 .env.local
  local key missing=""
  for key in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET DRIVE_ROOT_FOLDER GOOGLE_REFRESH_TOKEN; do
    if [[ -z "$(setting "$key")" ]]; then missing+=" $key"; fi
  done
  if [[ -n "$missing" ]]; then
    [[ -t 0 ]] || die "Missing in $(pwd)/.env.local:$missing. Run this script once by hand on the server."
    say "Connecting Google Drive (deploy/SETUP.md, steps 1 and 2, explains the values)"
    "${DOCKER[@]}" run --rm -it --user "$(id -u):$(id -g)" -v "$PWD:/work:z" -w /work node:24-slim \
      node scripts/drive-auth.mjs || die "Google Drive is not connected yet. Run this script again."
  fi
  if [[ -z "$(setting APP_SECRET)" ]]; then
    save_setting APP_SECRET "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
  fi
  if [[ -z "$(setting ADMIN_USERNAME)" ]]; then save_setting ADMIN_USERNAME superadmin; fi
  if [[ -z "$(setting ADMIN_PASSWORD)" ]]; then
    save_setting ADMIN_PASSWORD "$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
  fi
  if [[ -n "$DOMAIN" ]]; then save_setting SITE_URL "https://$DOMAIN"; fi
}

warn_low_memory() {
  [[ -r /proc/meminfo ]] || return 0
  local mb
  mb=$(awk '/^(MemTotal|SwapTotal):/ {sum += $2} END {print int(sum / 1024)}' /proc/meminfo)
  if (( mb < 2000 )); then
    echo "Note: this server has ${mb} MB of memory and swap together. If the build stops with 'Killed', add swap space."
  fi
}

compose() { "${DOCKER[@]}" compose -f compose.yaml "$@"; }

# Older versions of Compose have no time limit of their own.
start_and_wait() { timeout --foreground 120 "${DOCKER[@]}" compose -f compose.yaml up -d --no-build --wait; }

# The new version is already built, so the site is only away for the seconds of the restart.
wait_until_quiet() {
  [[ "$WAIT" == yes ]] || return 0
  local reply text last="" until=$((SECONDS + MAX_WAIT))
  while true; do
    # No answer means that nothing runs yet, or a version that cannot tell.
    reply=$(curl -s --max-time 10 "http://127.0.0.1:${TRIPSHOTS_PORT:-3100}/TripShots/api/status") || return 0
    [[ "$reply" == '{"busy":true'* ]] || return 0
    [[ -n "$last" ]] || say "Waiting until nobody is busy (--now skips this)"
    text=$(sed -n 's/.*"text":"\([^"]*\)".*/\1/p' <<< "$reply")
    if [[ "$text" != "$last" ]]; then echo "$text"; last=$text; fi
    if (( SECONDS >= until )); then
      echo "Not waiting any longer. Uploads continue by themselves after the restart."
      return 0
    fi
    sleep 5
  done
}

deploy() {
  local had_previous=no
  if "${DOCKER[@]}" image inspect tripshots:latest >/dev/null 2>&1; then
    "${DOCKER[@]}" tag tripshots:latest tripshots:previous
    had_previous=yes
  fi
  say "Building TripShots"
  warn_low_memory
  compose build --pull || die "The build failed. The running version was not changed."
  compose pull -q db || die "The database image could not be downloaded. The running version was not changed."
  wait_until_quiet
  say "Starting TripShots"
  if ! start_and_wait; then
    compose logs --tail 40 app || true
    [[ "$had_previous" == yes ]] || die "TripShots did not start. The log is above."
    say "The new version did not start. Putting the previous one back"
    "${DOCKER[@]}" tag tripshots:previous tripshots:latest
    start_and_wait || die "The previous version did not start either."
    die "The update failed, and the previous version is running again."
  fi
  # Removes only old TripShots images, not those of other projects.
  "${DOCKER[@]}" image prune -f --filter label=app=tripshots >/dev/null
}

check_drive() {
  local port reply
  port=${TRIPSHOTS_PORT:-3100}
  if reply=$(curl -sS --max-time 20 "http://127.0.0.1:$port/TripShots/api/folders") && [[ "$reply" == '{"trips"'* ]]; then
    echo "Google Drive is connected."
  elif [[ "$reply" == *'"sign_in"'* ]]; then
    echo "TripShots runs and asks visitors to sign in."
  else
    echo "Warning: TripShots runs, but Google Drive did not answer as expected: ${reply:-no reply}"
    echo "Check the values in .env.local, then run this script again."
  fi
}

connect_nginx() {
  [[ -n "$DOMAIN" ]] || return 0
  say "Connecting nginx for $DOMAIN"
  command -v nginx >/dev/null || [[ -x /usr/sbin/nginx ]] || die "nginx is not installed. Install it (Ubuntu: sudo apt install nginx, Oracle Linux: sudo dnf install nginx), then run this again."
  local port=${TRIPSHOTS_PORT:-3100} site=/etc/nginx/conf.d/tripshots.conf created=no
  sed "s/127\.0\.0\.1:3100/127.0.0.1:$port/" deploy/tripshots.locations.conf | sudo tee /etc/nginx/tripshots.locations.conf >/dev/null
  # Oracle Linux keeps sites in conf.d. Ubuntu also uses sites-enabled, which holds links (-R follows them).
  local places=(/etc/nginx/nginx.conf /etc/nginx/conf.d /etc/nginx/sites-enabled)
  if ! sudo grep -RqsE "^[[:space:]]*server_name([[:space:]][^;#]*)?[[:space:]]${DOMAIN//./\\.}[[:space:];]" "${places[@]}"; then
    sed "s/www\.domain-name\.com/$DOMAIN/" deploy/nginx-site.conf | sudo tee "$site" >/dev/null
    created=yes
  fi
  if command -v restorecon >/dev/null; then sudo restorecon -R /etc/nginx; fi
  if command -v getenforce >/dev/null && [[ "$(getenforce)" != Disabled ]]; then
    sudo setsebool -P httpd_can_network_connect 1
  fi
  if ! sudo nginx -t; then
    if [[ "$created" == yes ]]; then sudo rm -f "$site"; fi
    die "nginx does not accept the configuration, so it was not reloaded."
  fi
  sudo systemctl enable --now nginx
  sudo systemctl reload nginx
  if ! sudo grep -RqsE '^[[:space:]]*include[[:space:]]+/etc/nginx/tripshots\.locations\.conf;' "${places[@]}"; then
    echo "$DOMAIN already has an nginx site. Add this line inside its HTTPS server block:"
    echo "    include /etc/nginx/tripshots.locations.conf;"
    echo "Then run: sudo nginx -t && sudo systemctl reload nginx"
  elif [[ "$created" == yes ]]; then
    echo "For the free HTTPS certificate, run: sudo certbot --nginx -d $DOMAIN"
  fi
}

main() {
  while (( $# )); do
    case "$1" in
      --domain) DOMAIN=${2:-}; [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || die "--domain needs a name such as www.example.com"; shift 2 ;;
      --no-pull) PULL=no; shift ;;
      --now) WAIT=no; shift ;;
      -h|--help) sed -n '2,11s/^# \{0,1\}//p' "$0"; exit 0 ;;
      *) die "Unknown option: $1" ;;
    esac
  done
  cd "$(dirname "$0")"
  set -- # everything below uses the variables above
  pull_code
  install_docker
  connect_docker
  check_settings
  deploy
  check_drive
  connect_nginx
  say "TripShots is running on this server at http://127.0.0.1:${TRIPSHOTS_PORT:-3100}/TripShots/"
  echo "Admin page: $(setting SITE_URL)/TripShots/admin"
  echo "To see its username and password: grep ^ADMIN_ .env.local"
}

main "$@"
