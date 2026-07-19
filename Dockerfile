# Stage 1: Dependencies
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY packages/backend/package.json packages/backend/package.json
RUN npm ci --frozen-lockfile --ignore-scripts

# Stage 2: Builder
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY tsconfig.json ./
COPY packages/backend/tsconfig.json packages/backend/tsconfig.json
COPY packages/backend/src packages/backend/src
COPY packages/backend/package.json packages/backend/package.json
RUN npm run build -w packages/backend

# Stage 3: Runner (production)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

# Create non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence

# Copy production artifacts from builder
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/dist ./packages/backend/dist
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/package.json ./packages/backend/package.json
COPY --from=builder --chown=cadence:nodejs /app/package.json ./package.json
COPY --from=builder --chown=cadence:nodejs /app/package-lock.json ./package-lock.json

# Copy migrations directly (not part of the builder — they're static SQL files)
COPY --chown=cadence:nodejs packages/backend/migrations ./packages/backend/migrations

# Install only production dependencies
RUN npm ci --frozen-lockfile --production --ignore-scripts && \
    npm cache clean --force

USER cadence
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

CMD ["node", "packages/backend/dist/server.js"]
