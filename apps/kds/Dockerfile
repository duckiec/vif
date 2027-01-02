# syntax=docker/dockerfile:1.7
# Kitchen Display System (Vite static build) served by unprivileged nginx.
#
# VITE_* values are compiled at build time. The default VITE_API_URL=/ makes the
# KDS call the API and Socket.IO on its own origin (Caddy's KDS site routes
# /v1/*, health/docs, and /socket.io/* to the API); rebuild after changing it.
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

ARG VITE_API_URL=/
ARG VITE_HUB_URL=http://localhost:4000

ENV VITE_API_URL=$VITE_API_URL \
    VITE_HUB_URL=$VITE_HUB_URL

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .npmrc ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile --filter "kds..." --filter @vif/config --filter vif

RUN pnpm --filter @vif/tokens build \
 && pnpm --filter @vif/i18n build \
 && pnpm --filter @vif/domain build \
 && pnpm --filter @vif/config build \
 && pnpm --filter @vif/ui build \
 && pnpm --filter kds build

FROM nginxinc/nginx-unprivileged:1.29.3-alpine AS runtime
USER 101:101
COPY --from=build /repo/apps/kds/dist /usr/share/nginx/html
COPY --chown=101:101 deploy/selfhost/kds.nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
STOPSIGNAL SIGQUIT
CMD ["nginx", "-g", "daemon off;"]
