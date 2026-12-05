#!/usr/bin/env bash
# Install or update BitOne with Docker.
#
#   Install:  curl -fsSL https://raw.githubusercontent.com/KlemmyDev/bitone/main/install.sh | bash
#             (options after "bash -s --", e.g. curl ... | bash -s -- --channel stable)
#   Update:   cd bitone && bash install.sh
#
# It follows a release channel, chosen in BitOne or with --channel: nightly (every change, as it's merged to main),
# beta (pre-releases and releases; a new install's) or stable (releases only). An update goes to the channel's
# version, so after moving to a channel behind this one (nightly to stable) it goes back to that version.
#
# Runs on Linux (Docker is installed if it's missing, asking first), and on a Mac with Docker Desktop (started if it
# isn't running).
#
# Run from anywhere other than a BitOne folder, it downloads BitOne into ./bitone (installing git first if needed) and
# carries on from there. Run inside that folder, it updates it.
#
# Your data (data/) and settings (.env) are never overwritten, and only you can read them. Before each update the
# database is backed up to data/backups/: the newest 5 are kept, and the newest from each of the last 5 versions and
# from each channel (so the last one from before trying beta stays). If it can't be backed up, it stops before
# rebuilding.
#
# Options:  --channel nightly|beta|stable
#                        follow this release channel from now on (otherwise the one chosen in BitOne; beta for a
#                        new install). Its version is installed, newer or older than this one.
#           --no-backup  update even when the database can't be backed up first
#           -y, --yes    accept the defaults and don't ask anything. Settings can also be passed in, e.g.
#                        BITONE_ORIGIN=https://bitone.example.lan BITONE_PORT=3000 bash install.sh --yes
#           -h, --help   show this help
#
# Updating from BitOne ("Update now") is set up too: a cron job runs updater.sh every minute, which runs this script
# when BitOne asks, as you would.
#
# First install only:  BITONE_DIR=/path  folder to install into (default: ./bitone)
set -euo pipefail

APP=bitone
API=bitone-api
WEB=bitone-web
REPO=https://github.com/KlemmyDev/bitone.git
RAW=https://raw.githubusercontent.com/KlemmyDev/bitone/main/install.sh
CRON_TAG="# BitOne: updates from the web app"
DB=data/bitone.db
BACKUPS=data/backups

YES=0
PULL=1
HELP=0
BACKUP=1
CHANNEL=""
want_channel=0
for arg in "$@"; do
  if [ "$want_channel" = 1 ]; then CHANNEL="$arg"; want_channel=0; continue; fi
  case "$arg" in
    --channel) want_channel=1 ;;
    --channel=*) CHANNEL="${arg#--channel=}" ;;
    -y|--yes) YES=1 ;;
    --no-pull) PULL=0 ;;  # internal: used when the script restarts itself after updating
    --no-backup) BACKUP=0 ;;
    -h|--help) HELP=1 ;;
    *) echo "Unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done
[ "$want_channel" = 0 ] || { echo "--channel needs one of: nightly, beta, stable" >&2; exit 2; }
case "$CHANNEL" in ""|nightly|beta|stable) ;; *) echo "There's no '$CHANNEL' channel: it's nightly, beta or stable." >&2; exit 2 ;; esac

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*" >&2; }
die()  { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }
interactive() { [ "$YES" = 0 ] && { true </dev/tty; } 2>/dev/null; }  # asking needs a terminal we can open
# ask "Question" "default": prints the answer (the default when not interactive)
ask() {
  local answer
  if ! interactive; then printf '%s' "$2"; return; fi
  read -r -p "  $1${2:+ [$2]}: " answer </dev/tty
  printf '%s' "${answer:-$2}"
}
confirm() {
  local answer
  [ "$YES" = 1 ] && return 0
  interactive || return 1
  read -r -p "  $1 [y/N] " answer </dev/tty
  [[ "$answer" =~ ^[Yy] ]]
}
# .env helpers (KEY=value lines)
get_env() { sed -n "s/^$1=//p" "${2:-.env}" 2>/dev/null | head -n 1; }
set_env() {
  local tmp
  tmp="$(mktemp)"
  if grep -q "^$1=" .env; then
    awk -v k="$1" -v v="$2" 'BEGIN { FS = OFS = "=" } $1 == k { print k "=" v; next } { print }' .env >"$tmp"
  else
    cat .env >"$tmp"; printf '%s=%s\n' "$1" "$2" >>"$tmp"
  fi
  cat "$tmp" >.env; rm -f "$tmp"
}

# Where it's running: linux or mac.
case "$(uname -s)" in
  Darwin) OS=mac ;;
  Linux) OS=linux ;;
  *) die "BitOne installs on Linux or a Mac. On Windows, run it in a Linux machine or virtual machine instead." ;;
esac
SUDO=""  # Docker Desktop (Mac) runs as you: nothing here needs root there
if [ "$OS" != mac ] && [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi

# ---------------------------------------------------------------- find (or download) the app
# This script's own folder, when it's being run from a file rather than piped in from curl.
SELF_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; fi
is_app() { [ -f "$1/docker-compose.yml" ] && [ -d "$1/crates/api" ] && [ -f "$1/install.sh" ]; }

if [ "$HELP" = 1 ]; then
  if [ -n "$SELF_DIR" ]; then awk 'NR > 1 && /^set -euo/ { exit } NR > 1' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  else echo "Usage: curl -fsSL $RAW | bash -s -- [--yes] [--channel nightly|beta|stable]"; fi
  exit 0
fi

if [ -z "$SELF_DIR" ] || ! is_app "$SELF_DIR"; then
  DIR="${BITONE_DIR:-$(pwd)/bitone}"
  if is_app "$DIR"; then
    say "BitOne is already in $DIR: updating it"
  else
    [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ] && die "$DIR already exists and isn't a BitOne folder. Move it, or choose another folder with BITONE_DIR=/path."
    if ! git --version >/dev/null 2>&1; then  # (on a Mac, this offers to install the command line tools)
      warn "git is needed to download BitOne and to update it later."
      [ "$OS" = mac ] && die "Install git (xcode-select --install, or brew install git) and run this again."
      command -v apt-get >/dev/null 2>&1 || die "Install git (https://git-scm.com/downloads) and run this again."
      confirm "Install git now (apt-get install git)?" || die "Install git (apt install git) and run this again."
      $SUDO apt-get update -qq && $SUDO apt-get install -y -qq git
    fi
    say "Downloading BitOne into $DIR"
    git clone --branch main "$REPO" "$DIR"
  fi
  exec bash "$DIR/install.sh" "$@"
fi
cd "$SELF_DIR"
HERE="$SELF_DIR"

# ---------------------------------------------------------------- the release channel
# Kept in data/update/channel, where BitOne reads and changes it too. It's saved on every install, so BitOne shows the
# one this follows.
CHANNEL_FILE=data/update/channel
saved_channel="$(tr -d '[:space:]' <"$CHANNEL_FILE" 2>/dev/null || true)"
case "$saved_channel" in nightly|beta|stable) ;; *) saved_channel="" ;; esac
chosen="$CHANNEL"
[ -n "$CHANNEL" ] || [ -n "$saved_channel" ] || CHANNEL=beta  # none chosen yet: a new install follows beta
if [ -n "$CHANNEL" ] && [ "$CHANNEL" != "$saved_channel" ]; then
  # Written whole, beside the old one (which BitOne may have written): this folder is yours.
  if mkdir -p data/update 2>/dev/null && printf '%s\n' "$CHANNEL" >"$CHANNEL_FILE.tmp" 2>/dev/null && mv -f "$CHANNEL_FILE.tmp" "$CHANNEL_FILE"; then
    if [ -n "$chosen" ]; then info "Following the $CHANNEL channel from now on."
    else info "Following the $CHANNEL channel. BitOne (or --channel) changes it."; fi
  else
    warn "Couldn't save the channel in $CHANNEL_FILE: this update follows $CHANNEL, but BitOne may show another."
  fi
fi
CHANNEL="${CHANNEL:-$saved_channel}"
# The channel before this run changed it (kept when the script restarts itself), for naming the backups.
export BITONE_FROM_CHANNEL="${BITONE_FROM_CHANNEL:-${saved_channel:-$CHANNEL}}"

# The newest release tag on the channel (blank if there's none yet): v2026.12.0 is stable, v2026.12.0-beta (then
# -beta.2…) a pre-release, which beta follows as well; no other tags count. versionsort.suffix puts a version's betas
# before it, and the API and scripts/release.sh put them in the same order.
channel_tag() {
  local pattern='^v[0-9]+(\.[0-9]+)*(-beta(\.[0-9]+)?)?$'
  [ "$1" = stable ] && pattern='^v[0-9]+(\.[0-9]+)*$'
  git -c versionsort.suffix=- tag -l 'v[0-9]*' --sort=-v:refname | grep -E "$pattern" | head -n 1 || true
}

# ---------------------------------------------------------------- update the code
if [ "$PULL" = 1 ] && [ -d .git ]; then
  say "Getting the latest version ($CHANNEL)"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    die "These files have local changes, so the update would overwrite them. Commit or undo them (git checkout -- <file>) and run this again."
  fi
  before="$(git rev-parse HEAD)"
  export BITONE_FROM_COMMIT="${BITONE_FROM_COMMIT:-$before}"  # the version this update started from, across the restart below
  # Tags too, with any removed from GitHub (a release taken back) removed here.
  git fetch --quiet --tags --force --prune --prune-tags origin || die "Couldn't get the latest from GitHub: check this machine's internet connection, and run this again."
  if [ "$CHANNEL" = nightly ]; then
    # main, as it's merged: back on the branch if a release had been checked out.
    if [ "$(git symbolic-ref --quiet --short HEAD 2>/dev/null)" != main ]; then
      git checkout --quiet main 2>/dev/null || git checkout --quiet -b main --track origin/main
    fi
    git merge --quiet --ff-only origin/main
  else
    tag="$(channel_tag "$CHANNEL")"
    if [ -z "$tag" ]; then
      warn "Nothing has been released on the $CHANNEL channel yet, so this version stays. (bash install.sh --channel nightly follows every change.)"
    else
      git -c advice.detachedHead=false checkout --quiet --detach "refs/tags/$tag"
    fi
  fi
  after="$(git rev-parse HEAD)"
  where="$(git describe --tags --exact-match 2>/dev/null || git log -1 --format='%h')"
  if [ "$after" = "$before" ]; then
    info "Already up to date ($where, $(git log -1 --format='%cd' --date=short))."
  elif git merge-base --is-ancestor "$before" "$after"; then
    info "Updating to $where:"
    git log --oneline "$before..$after" | sed 's/^/  /'
  else
    # Moving to a channel behind this version: back to an older one. The database is backed up below first.
    info "Going back to $where, without these newer changes:"
    git log --oneline "$after..$before" | sed 's/^/  /'
  fi
  # This script may itself have changed: carry on with the new version.
  if [ "$after" != "$before" ] && ! git diff --quiet "$before" "$after" -- install.sh; then exec bash "$HERE/install.sh" --no-pull "$@"; fi
fi

# ---------------------------------------------------------------- Docker
say "Checking Docker"
# On a Mac, Docker Desktop is an app: start it if it isn't running.
if [ "$OS" = mac ] && ! docker info >/dev/null 2>&1 && open -ga Docker 2>/dev/null; then  # -g: in the background
  info "Starting Docker Desktop (this can take a minute)"
  for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
fi
if ! command -v docker >/dev/null 2>&1; then
  [ "$OS" = mac ] && die "Docker isn't installed. Install Docker Desktop (https://docs.docker.com/desktop/setup/install/mac-install/), open it once, and run this again."
  warn "Docker isn't installed."
  if confirm "Install it now with Docker's official install script (get.docker.com)?"; then
    command -v curl >/dev/null 2>&1 || die "curl is needed to download it: run 'apt install curl' and try again."
    curl -fsSL https://get.docker.com | $SUDO sh
  else
    die "Install Docker (https://docs.docker.com/engine/install/) and run this again."
  fi
fi
DOCKER="docker"
docker_ok() { docker info >/dev/null 2>&1 || { [ -n "$SUDO" ] && $SUDO docker info >/dev/null 2>&1; }; }
if command -v systemctl >/dev/null 2>&1 && systemctl cat docker.service >/dev/null 2>&1; then
  # Docker as a service (not Docker Desktop): start it if it isn't running, and have it start at boot so BitOne comes
  # back after a restart.
  if ! docker_ok; then info "Starting Docker"; $SUDO systemctl start docker || true; fi
  if [ "$(systemctl is-enabled docker 2>/dev/null)" != enabled ]; then $SUDO systemctl enable docker >/dev/null 2>&1 && info "Docker will now start at boot." || true; fi
fi
if ! docker info >/dev/null 2>&1; then
  if [ -n "$SUDO" ] && $SUDO docker info >/dev/null 2>&1; then DOCKER="$SUDO docker"
  elif [ "$OS" != mac ]; then die "Docker is installed but isn't running, or this user can't use it. Start it (systemctl start docker) or run this as root."
  else die "Docker Desktop isn't running yet. Start it, wait until it says it's running, and run this again."; fi
fi
if $DOCKER compose version >/dev/null 2>&1; then DC="$DOCKER compose"
elif command -v docker-compose >/dev/null 2>&1; then DC="${SUDO:+$SUDO }docker-compose"
else die "Docker Compose isn't available. Install the compose plugin (apt install docker-compose-plugin) and run this again."; fi
info "$($DOCKER --version)"

# This machine's address on the home network (blank if it can't tell).
lan_ip() {
  local ip="" iface
  if [ "$OS" = mac ]; then
    iface="$(route -n get default 2>/dev/null | awk '/interface:/ { print $2 }' || true)"
    ip="$(ipconfig getifaddr "${iface:-en0}" 2>/dev/null || true)"
  fi
  [ -n "$ip" ] || ip="$( (hostname -I 2>/dev/null || true) | awk '{ print $1 }')"
  printf '%s' "$ip"
}
# Wait until the web app answers, then show where it is.
wait_and_report() {
  local ok=0 ip port origin code
  info "Waiting for it to respond..."
  for _ in $(seq 1 60); do
    if $DOCKER exec "$WEB" node -e "fetch('http://127.0.0.1:3000/').then(r => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))" >/dev/null 2>&1; then ok=1; break; fi
    sleep 2
  done
  if [ "$ok" != 1 ]; then
    warn "It started but isn't responding yet. Recent logs:"
    $DC logs --tail=30
    exit 1
  fi
  port="$(get_env BITONE_PORT)"; port="${port:-3000}"
  origin="$(get_env BITONE_ORIGIN)"
  ip="$(lan_ip)"
  say "BitOne is running: ${origin:-http://${ip:-localhost}:$port}"
  [ -z "$origin" ] || [ "$origin" = "http://localhost:$port" ] || info "(On this machine it's also at http://localhost:$port.)"
  # Until the first account is made, creating it needs the one-time set-up code the API prints when it starts.
  code="$($DC logs --no-color api 2>/dev/null | grep -i 'set-\{0,1\}up code' | tail -n 1 | sed 's/^[^|]*| //' || true)"
  if [ -n "$code" ]; then info "$code"; fi
  info "New install? The first visit asks for the one-time set-up code: it's in $DC logs api"
  if [ "$OS" = mac ]; then
    info "It only runs while Docker Desktop is running: keep 'Start Docker Desktop when you sign in to your computer'"
    info "on (Docker Desktop → Settings → General)."
  fi
  info "Logs: $DC logs -f --tail=50"
}

# What the running API was started with (its commit, for naming the backup).
RUNNING_ENV="$($DOCKER inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$API" 2>/dev/null || true)"

# ---------------------------------------------------------------- backups
# Before an update the database is copied to data/backups/ as bitone-<when>-<version>.db, the version being the one
# that made it and its channel (2026.12.0-beta), so the last one from before a change of version is easy to find. The
# newest 5 are kept, and the newest from each of the last 5 versions and from each channel (the last on stable before
# trying beta).
#
# Files in data/ can belong to the API's own user: priv runs a command as you, then with sudo.
priv() { "$@" 2>/dev/null || { [ -n "$SUDO" ] && $SUDO "$@"; }; }
# Whether a file in data/ is there (asking sudo only when data/ can't be looked in).
in_data() { [ -e "$1" ] || { [ ! -x data ] && priv test -e "$1"; }; }
# The version a commit is, as backups are named: its version and the channel, e.g. 2026.12.0-beta.
version_label() {
  local v; v="$(git show "$1:crates/api/Cargo.toml" 2>/dev/null | sed -n 's/^version = "\(.*\)"$/\1/p' | head -n 1 | tr -cd '0-9A-Za-z.-' || true)"
  printf '%s-%s' "${v:-unknown}" "$2"
}
# The version being replaced: the commit the API running now was built from, else the one this update started from
# (blank outside a git checkout).
from_commit() {
  local c; c="$(printf '%s\n' "$RUNNING_ENV" | sed -n 's/^BITONE_COMMIT=//p' | head -n 1)"
  if [ -n "$c" ] && git cat-file -e "$c^{commit}" 2>/dev/null; then printf '%s' "$c"; return; fi
  printf '%s' "${BITONE_FROM_COMMIT:-$(git rev-parse HEAD 2>/dev/null || true)}"
}
# Older backups tidied away (see above). Only names this script makes count; anything else in the folder is left.
tidy_backups() {
  local files f rest version channel i=0 versions=" " channels=" " nversions=0 keep
  files="$(priv ls -1 "$BACKUPS" 2>/dev/null | grep -E '^bitone-[0-9]{8}-[0-9]{6}-.+\.db$' | sort -r || true)"
  for f in $files; do
    rest="${f#bitone-????????-??????-}"; version="${rest%.db}"; channel="${version##*-}"
    keep=0
    [ "$i" -lt 5 ] && keep=1
    case "$versions" in *" $version "*) ;; *) versions="$versions$version "; nversions=$((nversions + 1)); [ "$nversions" -le 5 ] && keep=1 ;; esac
    case "$channels" in *" $channel "*) ;; *) channels="$channels$channel "; keep=1 ;; esac
    [ "$keep" = 1 ] || priv rm -f "$BACKUPS/$f" "$BACKUPS/$f-wal" || true
    i=$((i + 1))
  done
}
# Back up the database (when there is one yet), as version $1. Fails if it couldn't be backed up.
STOPPED=0
trap 'if [ "$STOPPED" = 1 ]; then $DC start api >/dev/null 2>&1 || true; fi' EXIT  # stopped for a backup: started again
backup_database() {
  local label="$1" name dest owner ext
  in_data "$DB" || return 0
  name="bitone-$(date +%Y%m%d-%H%M%S)-$label.db"
  dest="$BACKUPS/$name"
  say "Backing up the database"
  priv mkdir -p "$BACKUPS" || return 1
  # SQLite's online backup, safe while BitOne keeps running: in the API's container (as the user it runs as, so the
  # file is its own and only its own), else with sqlite3 on this machine; failing those, by stopping the API and
  # copying the files.
  owner="$($DOCKER exec "$API" stat -c %u:%g /data 2>/dev/null || true)"
  if [ -n "$owner" ] && $DOCKER exec -u "$owner" "$API" sh -c 'umask 077 && sqlite3 /data/bitone.db ".backup /data/backups/$1"' sh "$name" 2>/dev/null; then :
  elif command -v sqlite3 >/dev/null 2>&1 && priv sqlite3 "$DB" ".backup '$dest'"; then :
  else
    info "Stopping the API to copy it (it starts again after)."
    $DC stop api >/dev/null 2>&1 || true
    STOPPED=1
    # With its write-ahead log, if it has one left: the two together are the database.
    for ext in "" -wal; do
      ! in_data "$DB$ext" || priv cp -p "$DB$ext" "$dest$ext" || return 1
    done
  fi
  info "$dest"
  tidy_backups
  info "Backups are in $HERE/$BACKUPS."
  info "Now and then, copy one somewhere other than this machine: a backup on the same disk is no help if the disk fails."
}

# ---------------------------------------------------------------- settings
# The default for a question: a value passed in the environment, then what .env already has.
current() { local passed="${!1-}"; printf '%s' "${passed:-$(get_env "$1")}"; }
# The host name in an address: https://bitone.example.lan:8443/ → bitone.example.lan
host_of() { printf '%s' "$1" | sed -e 's|^[a-zA-Z]*://||' -e 's|[/?#].*$||' -e 's|:[0-9]*$||' -e 's|^\[\(.*\)\]$|\1|'; }

configure() {
  local port origin rp
  port="$(ask "Port to serve BitOne on" "$(current BITONE_PORT)")"; port="${port:-3000}"
  set_env BITONE_PORT "$port"
  info "Sign-in uses passkeys, which browsers only allow over HTTPS (BitOne behind Caddy, Tailscale Serve or another"
  info "reverse proxy) or on http://localhost on this machine."
  origin="$(current BITONE_ORIGIN)"
  origin="$(ask "Address you'll open BitOne at" "${origin:-http://localhost:$port}")"
  origin="${origin%/}"
  set_env BITONE_ORIGIN "$origin"
  rp="$(current BITONE_RP_ID)"
  [ -n "$rp" ] || rp="$(host_of "$origin")"
  set_env BITONE_RP_ID "$rp"
  case "$origin" in
    https://*|http://localhost|http://localhost:*|http://127.0.0.1|http://127.0.0.1:*) ;;
    *) warn "$origin isn't HTTPS, so passkeys won't work there: put BitOne behind a reverse proxy with a certificate and set BITONE_ORIGIN in .env to its https:// address (then run bash install.sh)." ;;
  esac
  info "Saved to .env."
}

if [ ! -f .env ]; then
  say "First install: a few questions (press Enter to keep the suggestion)"
  (umask 077 && cp .env.example .env)  # yours alone, from the start (it holds the secrets)
  configure
fi
# Secrets the API needs (any *_SECRET left empty in .env): made once, kept in .env.
for key in $(sed -n 's/^\([A-Z0-9_]*_SECRET\)=.*$/\1/p' .env.example .env | sort -u); do
  if [ -z "$(get_env "$key")" ]; then
    set_env "$key" "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
    info "Generated $key in .env."
  fi
done
mkdir -p data
# Your settings (.env holds the secrets) and data are yours alone: no one else on this machine can read them. Only
# what's yours is changed; data/ may belong to the API's own user, and is left as it is then.
[ -d "$BACKUPS" ] || mkdir "$BACKUPS" 2>/dev/null || true
[ -O .env ] && chmod 600 .env 2>/dev/null || true
for d in data "$BACKUPS"; do [ -O "$d" ] && chmod 700 "$d" 2>/dev/null || true; done

# ---------------------------------------------------------------- back up, then build and start
FROM_VERSION="$(version_label "$(from_commit)" "$BITONE_FROM_CHANNEL")"
if [ "$BACKUP" = 0 ]; then
  warn "Not backing up the database (--no-backup)."
elif ! backup_database "$FROM_VERSION"; then
  die "Couldn't back up the database (see above), so it stopped before rebuilding: BitOne is still the version it was. Check there's space (df -h $HERE/data). To update without a backup, run bash install.sh --no-backup."
fi

# ---------------------------------------------------------------- updates from the web app
# A cron job runs updater.sh every minute: it says it's there (so BitOne offers "Update now"), and runs this script
# when BitOne asks. Its folder is made here, as you, so it can write in it (the API only adds a request to it).
mkdir -p data/update
if ! command -v crontab >/dev/null 2>&1; then
  info "Updating from BitOne needs cron, which isn't installed here: update with bash install.sh."
elif ! crontab -l 2>/dev/null | grep -qF "$HERE/updater.sh"; then
  say "Setting up updates from BitOne"
  { crontab -l 2>/dev/null | grep -vF "$CRON_TAG" || true; printf '* * * * * bash "%s/updater.sh" >/dev/null 2>&1 %s\n' "$HERE" "$CRON_TAG"; } | crontab - \
    && info "BitOne can now update itself when you choose Update now." \
    || warn "Couldn't add the cron job, so updates are by bash install.sh only."
fi

say "Building and starting"
# The commit goes into the API's image, so it can tell when GitHub has a newer version. A build argument rather than
# the environment, which sudo would leave behind.
$DC build --build-arg "BITONE_COMMIT=$(git rev-parse HEAD 2>/dev/null || true)"
$DC up -d --remove-orphans
STOPPED=0

# This app's build leftovers (images an update replaced). Only this app's own: anything else on this machine is left.
$DOCKER image prune -f --filter "label=com.docker.compose.project=$APP" >/dev/null 2>&1 || true
wait_and_report
