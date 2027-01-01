# Stage 1: Build Next.js Web & Mobile Browser App
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY apps/mobile/package.json apps/mobile/
COPY apps/web/package.json apps/web/

RUN --mount=type=cache,target=/root/.npm \
    NODE_OPTIONS="--dns-result-order=ipv4first" \
    npm ci --workspace=@my-chat-app/web --no-audit --no-fund --fetch-retries=5 --maxsockets=5 --loglevel=http

COPY apps/web ./apps/web

WORKDIR /app/apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Stage 2: Runtime Server with HTTP/WS Proxy + Next.js App Router
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOST=0.0.0.0
ENV PORT=8081
ENV BACKEND_URL=http://server:3000

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/web/package.json ./apps/web/package.json
COPY --from=builder /app/apps/web/server.mjs ./apps/web/server.mjs
COPY --from=builder /app/apps/web/next.config.mjs ./apps/web/next.config.mjs
COPY --from=builder /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=node:node /app/apps/web/.next ./apps/web/.next

WORKDIR /app/apps/web
USER node
EXPOSE 8081

CMD ["node", "server.mjs"]
