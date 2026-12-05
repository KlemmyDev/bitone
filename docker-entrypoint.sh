#!/bin/sh
# Starts the API in its container (Dockerfile.api's ENTRYPOINT), as an ordinary user rather than root.
#
# Docker starts it as root, so first it hands the data folder (/data) to the user the API runs as, then drops root for
# good (setpriv) before starting it:
#   - that user is whoever owns the data folder on this machine (on a Raspberry Pi, say, the user who installed it),
#     so the files stay theirs and updater.sh keeps writing in data/update; or uid 10001 when the folder is root's.
#   - anything made root's since the last start (a docker compose exec, a backup copied in) is handed over again.
#     Only those files are changed.
set -eu

umask 077  # the database, backups and anything else it makes are only the API's to read

if [ "$(id -u)" != 0 ]; then
  exec "$@"
fi

uid="$(stat -c %u /data)"
gid="$(stat -c %g /data)"
[ "$uid" != 0 ] || uid=10001
[ "$gid" != 0 ] || gid=10001
# -h: a link is changed itself, never what it points to.
find /data -xdev \( ! -user "$uid" -o ! -group "$gid" \) -exec chown -h "$uid:$gid" {} + 2>/dev/null \
  || echo "Couldn't hand everything in the data folder to uid $uid; if it can't write there, check data/'s owner on this machine." >&2

export HOME=/tmp  # nothing of its own outside /data
exec setpriv --reuid="$uid" --regid="$gid" --clear-groups -- "$@"
