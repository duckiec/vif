# syntax=docker/dockerfile:1.7
# API runtime image (NestJS + Fastify). Fly release_command runs migrations
# from packages/db/dist/migrate-cli.js before the new release takes traffic.
FROM node:26-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter "api..." --filter "vif"
RUN pnpm --filter @vif/domain build \
  && pnpm --filter @vif/db build \
  && pnpm --filter api build

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=3001
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
COPY --from=build /repo /repo
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
