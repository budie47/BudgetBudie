#!/bin/sh
set -e

# The web app runs as the unprivileged "node" user. It starts as root only to
# make sure its data folder exists and is writable, then drops privileges.
if [ "$(id -u)" = "0" ] && [ "$1" = "node" ]; then
  mkdir -p /data/receipts
  chown -R node:node /data 2>/dev/null || true
  exec su-exec node "$@"
fi

exec "$@"
