# syntax=docker/dockerfile:1.7
# Production API image (NestJS + Fastify).
#
# The same image also runs the one-shot `migrate` Compose service with:
#   node node_modules/@vif/db/dist/migrate-cli.js
# It never seeds demo data. `pnpm deploy --prod` assembles a runtime bundle
# with production dependencies only (no TypeScript, tsx, or test tooling).
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json .npmrc ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile --filter "api..." --filter vif

RUN pnpm --filter @vif/i18n build \
 && pnpm --filter @vif/domain build \
 && pnpm --filter @vif/db build \
 && pnpm --filter @vif/integrations build \
 && pnpm --filter api build \
 && pnpm --filter api deploy --prod /app

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3001
RUN mkdir -p /data/storage && chown -R node:node /data
WORKDIR /app
COPY --from=build /app ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:3001/readyz || exit 1
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]
