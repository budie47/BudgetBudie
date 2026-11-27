#!/bin/sh
# Runs backup-now once a day at BACKUP_TIME (24-hour HH:MM in the TZ time zone).
set -u

BACKUP_TIME="${BACKUP_TIME:-03:00}"
DEST="${BACKUP_DIR:-/backups}"
echo "[backup] daily backups at $BACKUP_TIME (${TZ:-UTC}) into $DEST"

# Wait for the database, then make a first backup if there has never been one.
until pg_isready -q; do sleep 2; done
if [ ! -f "$DEST/status.json" ]; then
  backup-now || true
fi

last_run=""
while true; do
  today="$(date +%F)"
  if [ "$(date +%H:%M)" = "$BACKUP_TIME" ] && [ "$last_run" != "$today" ]; then
    backup-now || true
    last_run="$today"
  fi
  sleep 20
done
