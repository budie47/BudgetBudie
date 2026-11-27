#!/bin/sh
# Makes one backup: a full database dump plus a copy of new receipt files.
# Connection settings come from the standard PGHOST/PGUSER/PGPASSWORD/PGDATABASE.
set -eu

DEST="${BACKUP_DIR:-/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
stamp="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST/database" "$DEST/receipts"
partial="$DEST/database/.budgetbudie-$stamp.dump.partial"
final="$DEST/database/budgetbudie-$stamp.dump"

json_escape() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr '\n' ' '; }

write_status() {
  ok="$1"; message="$2"; file="${3:-}"; size="${4:-0}"
  kept="$(find "$DEST/database" -maxdepth 1 -name 'budgetbudie-*.dump' | wc -l | tr -d ' ')"
  printf '{"ok":%s,"finishedAt":"%s","file":"%s","sizeBytes":%s,"kept":%s,"message":"%s"}\n' \
    "$ok" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$file")" "$size" "$kept" "$(json_escape "$message")" \
    > "$DEST/.status.json.tmp"
  mv -f "$DEST/.status.json.tmp" "$DEST/status.json"
}

echo "[backup] starting $stamp"
if ! err="$(pg_dump --format=custom --compress=6 --no-owner --file="$partial" 2>&1)"; then
  rm -f "$partial"
  echo "[backup] database dump failed: $err" >&2
  write_status false "Database dump failed: $err"
  exit 1
fi
mv -f "$partial" "$final"

# Receipt photos are copied once and never changed, so only new files are sent.
if [ -d /data/receipts ]; then
  if ! rsync -rt --ignore-existing /data/receipts/ "$DEST/receipts/"; then
    write_status false "Database saved, but copying receipts failed." "$final" "$(wc -c < "$final" | tr -d ' ')"
    exit 1
  fi
fi

find "$DEST/database" -maxdepth 1 -name 'budgetbudie-*.dump' -mtime +"$KEEP_DAYS" -delete
size="$(wc -c < "$final" | tr -d ' ')"
write_status true "" "$final" "$size"
echo "[backup] saved $(basename "$final") ($size bytes)"
