#!/bin/sh
# Usage: docker compose exec app reset-password you@example.com
exec node /app/scripts/reset-password.mjs "$@"
