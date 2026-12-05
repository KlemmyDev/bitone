#!/usr/bin/env bash
# BitOne helper for Proxmox VE. Run on the Proxmox host as root, from the web UI's Shell or over SSH. It creates a
# container with BitOne installed, or updates or checks one, without logging into the container.
#
#   bash <(curl -fsSL https://raw.githubusercontent.com/KlemmyDev/bitone/main/scripts/proxmox-lxc.sh)
#
#   bash proxmox-lxc.sh                    menu: default or advanced settings
#   bash proxmox-lxc.sh --yes              create with the recommended settings, no questions
#   bash proxmox-lxc.sh --ctid 130 --ip 192.168.1.60/24 --gateway 192.168.1.1 --yes
#   bash proxmox-lxc.sh --origin https://bitone.home.example --yes
#   bash proxmox-lxc.sh --update 130       update BitOne inside CT 130
#   bash proxmox-lxc.sh --status 130       version, channel, address and passkey readiness
#   bash proxmox-lxc.sh --setup-code 130   show the one-time code for creating the first account
#
# Settings: --ctid --hostname --cores --memory (MB) --disk (GB) --storage
#           --bridge --ip (dhcp or CIDR) --gateway --vlan --channel
#           --port --origin (the https:// address you'll open BitOne at, for passkeys)
#           --password --ssh-key FILE
set -euo pipefail

REPO="${BITONE_REPO:-KlemmyDev/bitone}"
APP_DIR=/opt/bitone

# Recommended: BitOne builds its own images on each update (a Rust API and a Next.js app), which wants 4 cores and
# 4 GB to finish in a few minutes, and ~20 GB for Docker's images and build cache, the database and its backups.
CORES=4 MEMORY=4096 DISK=20 SWAP=1024
CTID="" CT_HOSTNAME=bitone STORAGE="" BRIDGE=vmbr0 IP=dhcp GATEWAY="" VLAN="" CHANNEL=beta
PORT=3000 ORIGIN="" PASSWORD="" SSH_KEY="" YES=0 MODE=create TARGET=""

while [ $# -gt 0 ]; do
  case "$1" in
    --ctid) CTID="$2"; shift ;;
    --hostname) CT_HOSTNAME="$2"; shift ;;
    --cores) CORES="$2"; shift ;;
    --memory) MEMORY="$2"; shift ;;
    --disk) DISK="$2"; shift ;;
    --storage) STORAGE="$2"; shift ;;
    --bridge) BRIDGE="$2"; shift ;;
    --ip) IP="$2"; shift ;;
    --gateway) GATEWAY="$2"; shift ;;
    --vlan) VLAN="$2"; shift ;;
    --channel) CHANNEL="$2"; shift ;;
    --port) PORT="$2"; shift ;;
    --origin) ORIGIN="${2%/}"; shift ;;
    --password) PASSWORD="$2"; shift ;;
    --ssh-key) SSH_KEY="$2"; shift ;;
    --yes|-y) YES=1 ;;
    --update) MODE=update; TARGET="$2"; shift ;;
    --status) MODE=status; TARGET="$2"; shift ;;
    --setup-code) MODE=code; TARGET="$2"; shift ;;
    -h|--help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

if [ -t 1 ]; then B=$'\033[1m' G=$'\033[32m' Y=$'\033[33m' R=$'\033[31m' O=$'\033[38;5;208m' N=$'\033[0m'; else B='' G='' Y='' R='' O='' N=''; fi
say()  { printf '%s==>%s %s\n' "$O$B" "$N" "$*"; }
warn() { printf '%s!!%s  %s\n' "$Y" "$N" "$*" >&2; }
die()  { printf '%sxx%s  %s\n' "$R" "$N" "$*" >&2; exit 1; }

command -v pct >/dev/null 2>&1 || die "Run this on the Proxmox VE host. pct wasn't found."
[ "$(id -u)" -eq 0 ] || die "Run this as root on the Proxmox host."

in_ct() { pct exec "$1" -- bash -lc "$2"; }

# The one-time set-up code the API prints until the first account exists (blank once it does).
setup_code() {
  in_ct "$1" "cd $APP_DIR && docker compose logs --no-color api 2>/dev/null | grep -o 'set-up code [A-Z0-9]\{4\}-[A-Z0-9]\{4\}' | tail -n 1 | sed 's/set-up code //'" 2>/dev/null || true
}
has_account() {
  [ -z "$(in_ct "$1" "test -f $APP_DIR/data/setup-code && echo no" 2>/dev/null || true)" ]
}

# --- Update, status, set-up code ------------------------------------------------
ct_has_bitone() {
  pct status "$1" >/dev/null 2>&1 || die "There's no CT $1."
  pct status "$1" | grep -q running || { say "Starting CT $1"; pct start "$1"; sleep 3; }
  in_ct "$1" "test -f $APP_DIR/install.sh" || die "CT $1 doesn't have BitOne in $APP_DIR."
}

case "$MODE" in
  update) ct_has_bitone "$TARGET"; say "Updating BitOne in CT $TARGET"; in_ct "$TARGET" "bash $APP_DIR/install.sh --yes"; exit 0 ;;
  status)
    ct_has_bitone "$TARGET"
    in_ct "$TARGET" "cd $APP_DIR && echo \"version  \$(sed -n 's/^version = \"\\(.*\\)\"/\\1/p' crates/api/Cargo.toml | head -n1)\" \
      && echo \"commit   \$(git rev-parse --short HEAD)\" && echo \"channel  \$(cat data/update/channel 2>/dev/null || echo beta)\" \
      && echo \"address  \$(sed -n 's/^BITONE_ORIGIN=//p' .env)\" \
      && echo \"running  \$(docker compose ps --format '{{.Service}}: {{.Status}}' | paste -sd ',' - | sed 's/,/, /g')\""
    origin="$(in_ct "$TARGET" "sed -n 's/^BITONE_ORIGIN=//p' $APP_DIR/.env")"
    case "$origin" in https://*) echo "passkeys ready (https)";; *) echo "passkeys off until BitOne is at an https:// address (--origin)";; esac
    if has_account "$TARGET"; then echo "account  set up"; else echo "account  not yet: set-up code $(setup_code "$TARGET")"; fi
    exit 0 ;;
  code)
    ct_has_bitone "$TARGET"
    if has_account "$TARGET"; then echo "CT $TARGET already has an account, so there's no set-up code."; else echo "Set-up code: $(setup_code "$TARGET")"; fi
    exit 0 ;;
esac

# --- Defaults from this host ----------------------------------------------------
[ -n "$CTID" ] || CTID="$(pvesh get /cluster/nextid)"

# Storages that can hold container disks, with free space in GB.
storages() { pvesm status -content rootdir 2>/dev/null | awk 'NR>1 && $3=="active" {printf "%s %d\n", $1, $6/1048576}'; }
free_gb() { storages | awk -v s="$1" '$1==s {print $2}'; }
if [ -z "$STORAGE" ]; then
  STORAGE="$(storages | awk '$1=="local-lvm"{print $1}')"
  [ -n "$STORAGE" ] || STORAGE="$(storages | sort -k2 -n -r | awk 'NR==1{print $1}')"
fi
TEMPLATE_STORAGE="$(pvesm status -content vztmpl 2>/dev/null | awk 'NR>1 && $3=="active" {print $1}' | head -n 1)"
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-local}"

# --- Menus -----------------------------------------------------------------------
TITLE="BitOne for Proxmox VE"
HAVE_WT=0; command -v whiptail >/dev/null 2>&1 && [ -t 0 ] && HAVE_WT=1
wt() { whiptail --backtitle "$TITLE" "$@" 3>&1 1>&2 2>&3; }
cancelled() { clear; echo "Cancelled. Nothing was created."; exit 0; }
input() { # input "Label" default -> value
  wt --title "Advanced settings" --inputbox "$1" 10 70 "$2" || cancelled
}

advanced() {
  CTID="$(input "Container ID" "$CTID")"
  CT_HOSTNAME="$(input "Hostname" "$CT_HOSTNAME")"
  CORES="$(input "CPU cores (recommended: 4, for quick updates)" "$CORES")"
  MEMORY="$(input "Memory in MB (recommended: 4096, for building updates)" "$MEMORY")"
  DISK="$(input "Disk size in GB (recommended: 20)" "$DISK")"

  local items=() name gb
  while read -r name gb; do items+=("$name" "${gb} GB free"); done < <(storages)
  [ ${#items[@]} -gt 0 ] || die "No active storage can hold container disks."
  STORAGE="$(wt --title "Storage" --default-item "$STORAGE" --menu "Where should the container's disk live?" 16 64 6 "${items[@]}")" || cancelled

  BRIDGE="$(input "Network bridge" "$BRIDGE")"
  if wt --title "Network" --yes-button "DHCP" --no-button "Static IP" --yesno "How should the container get its address?\n\nA static IP (or a DHCP reservation) keeps BitOne at the same address, which its sign-in is tied to." 12 70; then
    IP=dhcp GATEWAY=""
  else
    IP="$(input "Static IP with prefix, e.g. 192.168.1.60/24" "${IP/dhcp/}")"
    GATEWAY="$(input "Gateway, e.g. 192.168.1.1" "$GATEWAY")"
  fi
  VLAN="$(input "VLAN tag (leave blank for none)" "$VLAN")"
  PORT="$(input "Port BitOne listens on inside the container" "$PORT")"
  ORIGIN="$(input "https:// address you'll open BitOne at, for passkeys (e.g. https://bitone.home.example via Caddy or Tailscale). Leave blank to use http://<container IP>:$PORT with password sign-in until you set one up." "$ORIGIN")"
  ORIGIN="${ORIGIN%/}"

  CHANNEL="$(wt --title "Release channel" --default-item "$CHANNEL" --menu "Which updates should BitOne follow?" 14 72 3 \
    stable "Tested releases only. Best for keeping bitcoin safe." \
    beta "New features a little earlier (the default for now)." \
    nightly "Every change as soon as it lands. Can break.")" || cancelled

  if wt --title "Container login" --defaultno --yesno "Set a root password for the container's console?\n\nNot needed for BitOne itself: you can always get in with 'pct enter $CTID' from this host." 12 64; then
    local p1 p2
    p1="$(wt --title "Container login" --passwordbox "Root password" 10 64)" || cancelled
    p2="$(wt --title "Container login" --passwordbox "Root password again" 10 64)" || cancelled
    [ "$p1" = "$p2" ] || { wt --msgbox "The passwords didn't match. No password was set." 8 50; p1=""; }
    PASSWORD="$p1"
  fi
  if [ -f /root/.ssh/authorized_keys ] && wt --title "Container login" --defaultno --yesno "Copy this host's SSH keys (/root/.ssh/authorized_keys) into the container?" 10 64; then
    SSH_KEY=/root/.ssh/authorized_keys
  fi
}

if [ "$YES" -eq 0 ] && [ "$HAVE_WT" -eq 1 ]; then
  choice="$(wt --title "$TITLE" --menu "Create a container running BitOne: your hardware wallets and exchanges in one place, swept home to cold storage.\n\nRecommended: $CORES cores, $((MEMORY / 1024)) GB RAM, $DISK GB disk on $STORAGE, DHCP, $CHANNEL updates." 18 74 2 \
    default "Use the recommended settings" \
    advanced "Choose each setting")" || cancelled
  [ "$choice" = advanced ] && advanced
elif [ "$YES" -eq 0 ] && [ "$HAVE_WT" -eq 0 ]; then
  warn "No menu available here (whiptail missing or not a terminal). Using the settings from the command line."
fi

# --- Check the settings -----------------------------------------------------------
num() { [[ "$2" =~ ^[0-9]+$ ]] || die "$1 must be a number (got '$2')."; }
num "Container ID" "$CTID"; num "Cores" "$CORES"; num "Memory" "$MEMORY"; num "Disk" "$DISK"; num "Port" "$PORT"
[ "$CTID" -ge 100 ] || die "Container IDs start at 100."
pct status "$CTID" >/dev/null 2>&1 && die "CT $CTID already exists. Pick another ID, or update it with --update $CTID."
[ -n "$VLAN" ] && num "VLAN" "$VLAN"
case "$CHANNEL" in nightly|beta|stable) ;; *) die "Channel must be nightly, beta or stable." ;; esac
[[ "$CT_HOSTNAME" =~ ^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$ ]] || die "Hostname '$CT_HOSTNAME' isn't valid."
ip link show "$BRIDGE" >/dev/null 2>&1 || die "There's no network bridge called $BRIDGE on this host."
if [ "$IP" != dhcp ]; then
  [[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]] || die "Static IP must look like 192.168.1.60/24."
  [ -n "$GATEWAY" ] || die "A static IP needs a gateway (--gateway)."
fi
if [ -n "$ORIGIN" ]; then
  [[ "$ORIGIN" =~ ^https?://[^/]+$ ]] || die "--origin must be an address like https://bitone.home.example (no path)."
  [[ "$ORIGIN" == https://* ]] || warn "$ORIGIN isn't https://, so passkeys won't work there. Password sign-in still will."
fi
[ -z "$SSH_KEY" ] || [ -f "$SSH_KEY" ] || die "SSH key file $SSH_KEY doesn't exist."

[ "$CORES" -lt 2 ] && warn "Fewer than 2 cores makes updates slow: each one builds new images."
[ "$MEMORY" -lt 3072 ] && warn "Less than 3 GB of RAM can make the Rust build in an update run out of memory."
[ "$DISK" -lt 12 ] && warn "Less than 12 GB leaves little room for Docker's images, build cache and backups."

FREE="$(free_gb "$STORAGE")"
[ -n "$FREE" ] || die "Storage '$STORAGE' isn't active or can't hold container disks."
if [ "$FREE" -lt "$DISK" ]; then
  msg="$STORAGE has $FREE GB free, less than the $DISK GB disk. Thin storage allows this, but the container will fail when the pool fills up."
  if [ "$YES" -eq 0 ] && [ "$HAVE_WT" -eq 1 ]; then
    wt --title "Not much space" --yesno "$msg\n\nCreate it anyway?" 12 70 || cancelled
  else
    warn "$msg"
  fi
fi

NET="name=eth0,bridge=$BRIDGE,ip=$IP"
[ "$IP" != dhcp ] && NET="$NET,gw=$GATEWAY"
[ -n "$VLAN" ] && NET="$NET,tag=$VLAN"

if [ "$YES" -eq 0 ] && [ "$HAVE_WT" -eq 1 ]; then
  wt --title "Ready to create" --yes-button "Create" --no-button "Cancel" --yesno \
"CT $CTID: $CT_HOSTNAME
CPU      $CORES cores
Memory   $MEMORY MB (+$SWAP MB swap)
Disk     $DISK GB on $STORAGE
Network  $BRIDGE, ${IP}${GATEWAY:+ via $GATEWAY}${VLAN:+, VLAN $VLAN}
Address  ${ORIGIN:-http://<container IP>:$PORT (password sign-in)}
Updates  $CHANNEL channel
Login    ${PASSWORD:+root password, }${SSH_KEY:+SSH keys, }pct enter $CTID

Unprivileged, with nesting for Docker, starting at boot." 20 70 || cancelled
  clear
fi

# --- Create ------------------------------------------------------------------------
say "Finding the newest Debian template"
pveam update >/dev/null 2>&1 || warn "Couldn't refresh the template list; using what's known."
TEMPLATE="$(pveam available --section system | awk '{print $2}' | grep -E '^debian-[0-9]+-standard_.*_amd64\.tar\.zst$' | sort -V | tail -n 1)"
[ -n "$TEMPLATE" ] || die "No Debian template is available from pveam."
if ! pveam list "$TEMPLATE_STORAGE" | grep -q "$TEMPLATE"; then
  say "Downloading $TEMPLATE to $TEMPLATE_STORAGE"
  pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"
fi

say "Creating CT $CTID ($CT_HOSTNAME): $CORES cores, $MEMORY MB, $DISK GB on $STORAGE"
# shellcheck disable=SC2054  # "nesting=1,keyctl=1" is one comma-separated pct value
args=(
  --hostname "$CT_HOSTNAME"
  --cores "$CORES" --memory "$MEMORY" --swap "$SWAP"
  --rootfs "$STORAGE:$DISK"
  --net0 "$NET"
  --features nesting=1,keyctl=1
  --unprivileged 1 --onboot 1 --ostype debian
  --timezone host
  --tags bitone
)
[ -n "$PASSWORD" ] && args+=(--password "$PASSWORD")
[ -n "$SSH_KEY" ] && args+=(--ssh-public-keys "$SSH_KEY")
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" "${args[@]}"
pct start "$CTID"

say "Waiting for the network"
online=0
for _ in $(seq 1 45); do
  if in_ct "$CTID" "getent hosts github.com >/dev/null" 2>/dev/null; then online=1; break; fi
  sleep 2
done
[ "$online" -eq 1 ] || die "CT $CTID can't reach the internet. Check bridge $BRIDGE${IP:+ and the address $IP}. The container was kept: pct destroy $CTID to remove it."

ADDRESS="$(in_ct "$CTID" "hostname -I | awk '{print \$1}'")"
[ -n "$ADDRESS" ] || die "CT $CTID didn't get an address. The container was kept: pct destroy $CTID to remove it."
# Sign-in is tied to this address (BitOne refuses changes from any other), so it has to be the one people open.
ORIGIN="${ORIGIN:-http://$ADDRESS:$PORT}"

say "Installing BitOne ($CHANNEL channel). The first build takes several minutes."
in_ct "$CTID" "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl git ca-certificates cron >/dev/null"
in_ct "$CTID" "curl -fsSL https://raw.githubusercontent.com/$REPO/main/install.sh \
  | BITONE_DIR=$APP_DIR BITONE_PORT=$PORT BITONE_ORIGIN=$ORIGIN bash -s -- --yes --channel $CHANNEL"

# A short command inside the container: bitone-update, bitone-update --channel stable, …
in_ct "$CTID" "printf '#!/bin/sh\nexec bash $APP_DIR/install.sh \"\$@\"\n' > /usr/local/bin/bitone-update && chmod +x /usr/local/bin/bitone-update"

CODE="$(setup_code "$CTID")"
case "$ORIGIN" in
  https://*) PASSKEYS="Passkeys: ready at $ORIGIN (point your reverse proxy at http://$ADDRESS:$PORT)." ;;
  *) PASSKEYS="Passkeys: off until BitOne is at an https:// address. Put it behind Caddy or Tailscale Serve, then set BITONE_ORIGIN in $APP_DIR/.env and run bitone-update." ;;
esac

# Notes in the container's Summary panel. The set-up code isn't kept here: it's only needed once.
pct set "$CTID" --description "## BitOne
Keep your bitcoin in your own hands.

**Open:** [$ORIGIN]($ORIGIN)

**First visit:** create the account with the one-time set-up code:
\`bash proxmox-lxc.sh --setup-code $CTID\`

**Update:** Settings › System & updates in BitOne, or on this host:
\`bash proxmox-lxc.sh --update $CTID\`

**Check:** \`bash proxmox-lxc.sh --status $CTID\`

Inside the container: \`bitone-update\` · code in \`$APP_DIR\` · data in \`$APP_DIR/data\`" >/dev/null

cat <<EOF

${G}${B}BitOne is running in CT $CTID:${N} $ORIGIN

  First visit:             create your account with set-up code ${B}${CODE:-(see: bash proxmox-lxc.sh --setup-code $CTID)}${N}
  $PASSKEYS

  Update from this host:   bash proxmox-lxc.sh --update $CTID
  Check it:                bash proxmox-lxc.sh --status $CTID
  Or use Settings > System & updates in BitOne itself.

EOF
