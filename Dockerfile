# Stage 1: all dependencies (needed to build both workspaces)
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/package.json
COPY packages/web/package.json packages/web/package.json
RUN npm ci --frozen-lockfile

# Stage 2: compile backend + build SPA
FROM deps AS builder
COPY tsconfig.json ./
COPY packages/backend/tsconfig.json packages/backend/tsconfig.json
COPY packages/backend/src packages/backend/src
COPY packages/backend/migrations packages/backend/migrations
COPY packages/backend/package.json packages/backend/package.json
COPY packages/web/index.html packages/web/index.html
COPY packages/web/vite.config.ts packages/web/vite.config.ts
COPY packages/web/tsconfig.json packages/web/tsconfig.json
COPY packages/web/tsconfig.app.json packages/web/tsconfig.app.json
COPY packages/web/tsconfig.node.json packages/web/tsconfig.node.json
COPY packages/web/src packages/web/src
RUN npm run build -w packages/backend && npm run build -w packages/web

# Stage 3: production dependencies only (web workspace deliberately absent)
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/package.json
RUN npm ci --frozen-lockfile --omit=dev --ignore-scripts && npm cache clean --force

# Stage 4: runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# pg_dump for admin backups
RUN apk add --no-cache postgresql-client

# Create non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence

COPY --from=prod-deps --chown=cadence:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/dist ./packages/backend/dist
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/migrations ./packages/backend/migrations
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/package.json ./packages/backend/package.json
COPY --from=builder --chown=cadence:nodejs /app/packages/web/dist ./packages/web/dist
COPY --from=builder --chown=cadence:nodejs /app/package.json ./package.json

# Restore scripts ship with the image (OPS-04): the prepared command runs
# /app/scripts/restore-apply.sh in a one-off container, with sql/ beside it.
# Read+execute only for the runtime user; root owns content via a-w (T-14-19).
COPY --chown=cadence:nodejs scripts ./scripts
RUN chmod -R a+rX,a-w ./scripts && chmod +x ./scripts/*.sh

# Writable backup and log directories owned by the runtime user
RUN mkdir -p /var/backups/cadence /var/log/cadence && \
    chown -R cadence:nodejs /var/backups/cadence /var/log/cadence

USER cadence
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "packages/backend/dist/server.js"]
