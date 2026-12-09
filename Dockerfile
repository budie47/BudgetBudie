# syntax=docker/dockerfile:1

# Alpine is pinned: the backup tools need the PostgreSQL 16 client, which
# newer Alpine releases no longer ship. Move up together with the database.
FROM node:22-alpine3.24 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine3.24 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine3.24 AS runner
ARG APP_VERSION=dev
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    APP_VERSION=${APP_VERSION} \
    BACKUP_DIR=/backups
# pg_dump/pg_restore for backups, rsync for receipt copies, su-exec to drop root.
RUN apk add --no-cache postgresql16-client rsync su-exec tzdata
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY drizzle ./drizzle
COPY scripts/reset-password.mjs ./scripts/reset-password.mjs
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint
COPY scripts/backup-now.sh /usr/local/bin/backup-now
COPY scripts/backup-loop.sh /usr/local/bin/backup-loop
COPY scripts/restore.sh /usr/local/bin/restore
COPY scripts/reset-password.sh /usr/local/bin/reset-password
RUN chmod +x /usr/local/bin/docker-entrypoint /usr/local/bin/backup-now /usr/local/bin/backup-loop \
      /usr/local/bin/restore /usr/local/bin/reset-password
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint"]
CMD ["node", "server.js"]
