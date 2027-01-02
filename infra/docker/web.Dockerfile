# syntax=docker/dockerfile:1.7
# Manager web runtime image (Next.js). NEXT_PUBLIC_* build args are inlined by
# Next at build time; server-only VIF_API_URL is provided at runtime via Fly env.
FROM node:26-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
ARG NEXT_PUBLIC_VIF_ENV=production
ARG NEXT_PUBLIC_VIF_RELEASE=dev
ARG NEXT_PUBLIC_SENTRY_DSN=
ENV NEXT_PUBLIC_VIF_ENV=$NEXT_PUBLIC_VIF_ENV \
  NEXT_PUBLIC_VIF_RELEASE=$NEXT_PUBLIC_VIF_RELEASE \
  NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
  NEXT_TELEMETRY_DISABLED=1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter "web..." --filter @vif/config --filter "vif"
RUN pnpm --filter web build

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
ENV PORT=3000
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/web
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
