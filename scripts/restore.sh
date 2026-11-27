#!/bin/sh
# Restores the database from a backup file.
#   restore                 lists backups and restores the newest after asking
#   restore <file> [--yes]  restores that file (name or full path)
#   restore --yes           restores the newest without asking
# Stop the app first:  docker compose stop app
set -eu

DEST="${BACKUP_DIR:-/backups}"
yes=""
if [ "${1:-}" = "--yes" ]; then yes=1; shift; fi
file="${1:-}"
if [ "${2:-}" = "--yes" ]; then yes=1; fi
if [ -z "$file" ]; then
  echo "Backups in $DEST/database (newest first):"
  ls -1t "$DEST"/database/budgetbudie-*.dump 2>/dev/null | head -20 || true
  file="$(ls -1t "$DEST"/database/budgetbudie-*.dump 2>/dev/null | head -1 || true)"
fi
case "$file" in
  /*) ;;
  *) [ -f "$DEST/database/$file" ] && file="$DEST/database/$file" ;;
esac
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "No backup file found." >&2
  exit 1
fi

if [ -z "$yes" ]; then
  printf 'This replaces ALL current data with %s. Type RESTORE to continue: ' "$(basename "$file")"
  read -r answer
  [ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
fi

echo "Restoring $(basename "$file")…"
pg_restore --clean --if-exists --no-owner --single-transaction --dbname="${PGDATABASE}" "$file"
echo "Done. Start the app again with: docker compose start app"
