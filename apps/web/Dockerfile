# syntax=docker/dockerfile:1.7
# Manager web production image (Next.js standalone output).
#
# NEXT_PUBLIC_API_URL / VIF_PUBLIC_API_URL are compiled into the browser bundle
# and CSP headers at build time; rebuild this image when the public API origin
# changes. VIF_API_URL is server-only and is supplied at runtime (http://api:3001).
FROM node:26-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

ARG VIF_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG VIF_ENV=production
ARG NEXT_PUBLIC_VIF_ENV=production
ARG NEXT_PUBLIC_VIF_RELEASE=0.1.0
ARG NEXT_PUBLIC_SENTRY_DSN=
ARG VIF_COOKIE_NAME=vif_session
ARG VIF_COOKIE_DOMAIN=
ARG VIF_COOKIE_SECURE=false

ENV VIF_STANDALONE=1 \
    VIF_PUBLIC_API_URL=$VIF_PUBLIC_API_URL \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    VIF_ENV=$VIF_ENV \
    NEXT_PUBLIC_VIF_ENV=$NEXT_PUBLIC_VIF_ENV \
    NEXT_PUBLIC_VIF_RELEASE=$NEXT_PUBLIC_VIF_RELEASE \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    VIF_COOKIE_NAME=$VIF_COOKIE_NAME \
    VIF_COOKIE_DOMAIN=$VIF_COOKIE_DOMAIN \
    VIF_COOKIE_SECURE=$VIF_COOKIE_SECURE \
    NEXT_TELEMETRY_DISABLED=1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .npmrc ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile --filter "web..." --filter @vif/config --filter vif

RUN pnpm --filter @vif/tokens build \
 && pnpm --filter @vif/i18n build \
 && pnpm --filter @vif/domain build \
 && pnpm --filter @vif/config build \
 && pnpm --filter @vif/ui build \
 && mkdir -p apps/web/public \
 && pnpm --filter web build

FROM node:26-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/login || exit 1
STOPSIGNAL SIGTERM
CMD ["node", "apps/web/server.js"]
