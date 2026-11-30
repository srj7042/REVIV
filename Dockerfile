# ====================================================================
# Multi-stage production Dockerfile for REVIV Monorepo
# ====================================================================
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Stage 1: Dependencies & Build
FROM base AS builder
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/db/package.json ./packages/db/
COPY packages/mcp-server/package.json ./packages/mcp-server/
COPY packages/api/package.json ./packages/api/
COPY apps/dashboard/package.json ./apps/dashboard/

RUN pnpm install --frozen-lockfile || pnpm install

COPY packages/ ./packages/
COPY apps/ ./apps/

RUN pnpm -r run build

# Stage 2: REST API Runtime
FROM base AS api-runtime
WORKDIR /app
RUN apk add --no-cache curl
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core ./packages/core
COPY --from=builder /app/packages/db ./packages/db
COPY --from=builder /app/packages/api ./packages/api

EXPOSE 8000
CMD ["node", "packages/api/dist/bin/server.js"]

# Stage 3: MCP Remote HTTP/SSE Server Runtime
FROM base AS mcp-runtime
WORKDIR /app
RUN apk add --no-cache curl
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/core ./packages/core
COPY --from=builder /app/packages/db ./packages/db
COPY --from=builder /app/packages/mcp-server ./packages/mcp-server

EXPOSE 3001
CMD ["node", "-e", "import('./packages/mcp-server/dist/transports/http.js').then(m => m.startHttpMcpServer(process.env.PORT || 3001))"]

# Stage 4: Dashboard Runtime (Nginx or static serve)
FROM base AS dashboard-runtime
WORKDIR /app
RUN npm install -g serve
COPY --from=builder /app/apps/dashboard/dist ./dist

EXPOSE 3000
CMD ["serve", "-s", "dist", "-l", "3000"]
