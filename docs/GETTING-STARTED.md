<!-- generated-by: gsd-doc-writer -->
# Getting Started with Cadence

Cadence is a self-hosted running training platform. This guide covers getting a local development environment running.

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | >= 22 |
| npm | (ships with Node.js) |
| Docker | Latest (for PostgreSQL via Docker Compose) |

---

## Quick Start (Docker Compose)

This is the fastest path to a running backend.

```bash
# 1. Clone the repository
git clone <repo-url>
cd cadence

# 2. Copy environment configuration
cp .env.example .env

# 3. Edit .env — set DB_PASSWORD and JWT_SECRET (JWT_SECRET must be >= 32 chars)
#    Generate a JWT secret with: openssl rand -hex 64

# 4. Start PostgreSQL and the backend
docker compose up -d

# 5. Run database migrations
npm run db:migrate

# 6. Seed plan templates
npm run db:seed
```

The API is now available at `http://localhost:3000/api/health`.

---

## Manual Development Setup

Use this when you want to run the backend outside of Docker (e.g., with hot-reload via tsx).

### 1. Install dependencies

```bash
npm install
```

### 2. Start PostgreSQL

```bash
# Option A: Using Docker (recommended for consistency)
docker compose up -d db

# Option B: Using a local PostgreSQL 17 installation
# Ensure a database named "cadence" is available
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and update `DATABASE_URL` if your PostgreSQL credentials differ from the defaults. At minimum, set:

- `DB_PASSWORD` — PostgreSQL password
- `JWT_SECRET` — random string, minimum 32 characters (generate with `openssl rand -hex 64`)

See [CONFIGURATION.md](./CONFIGURATION.md) for the full environment variable reference.

### 4. Run database migrations

```bash
npm run db:migrate
```

This creates all tables defined in the Drizzle ORM schema.

### 5. Seed plan templates

```bash
npm run db:seed
```

This inserts 5 plan templates (5K, 10K, Half Marathon, Marathon, Custom).

### 6. Start the development server

```bash
npm run dev
```

The server starts at `http://localhost:3000` with tsx watch mode (restarts on file changes).

---

## First User Registration

The first registered user is automatically assigned the admin role (`isAdmin: true`). All subsequent users are regular members.

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"your-password","name":"Admin"}'
```

Response includes `accessToken` and `refreshToken` — use the access token in the `Authorization: Bearer <token>` header for authenticated requests.

---

## Frontend Setup

### Web app (React + Vite)

```bash
npm run dev -w packages/web
```

The web app runs on the port assigned by Vite (typically `http://localhost:5173`).

### Mobile app (React Native + Expo)

```bash
cd packages/mobile
npx expo start
```

Scan the QR code with Expo Go on your device, or press `a` (Android) / `i` (iOS) for a simulator.

---

## Next Steps

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture and component overview
- [CONFIGURATION.md](./CONFIGURATION.md) — Environment variables reference
- [README.md](../README.md) — Project overview and usage examples
