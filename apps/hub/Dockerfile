# syntax=docker/dockerfile:1.7
# Venue Hub production image (Fastify + SQLite + WebSocket appliance).
# Data (SQLite database + print spool) lives under HUB_DATA_DIR=/data/hub.
FROM node:26-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json .npmrc ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile --filter "hub..." --filter vif

RUN pnpm --filter @vif/i18n build \
 && pnpm --filter @vif/domain build \
 && pnpm --filter @vif/db build \
 && pnpm --filter hub build \
 && pnpm --filter hub deploy --prod /app

FROM node:26-alpine AS runtime
ENV NODE_ENV=production \
    HUB_HOST=0.0.0.0 \
    HUB_PORT=4000 \
    HUB_DATA_DIR=/data/hub
RUN mkdir -p /data/hub && chown -R node:node /data
WORKDIR /app
COPY --from=build /app ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:4000/health || exit 1
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]
