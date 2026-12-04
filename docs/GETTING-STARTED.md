<!-- generated-by: gsd-doc-writer -->
# Getting Started with Cadence

Cadence is a self-hosted running training platform. This guide covers getting a local development environment running.

---

## Prerequisites

| Tool | Version | Required for |
|------|---------|--------------|
| Node.js | >= 22 | Both paths |
| npm | (ships with Node.js) | Both paths |
| PostgreSQL | 17 | Standard setup only |
| Docker | Latest | Docker setup only |

---

Choose the setup path that fits your workflow:

| Path | When to use |
|------|-------------|
| **Standard** | Run everything natively on your host machine with a local PostgreSQL |
| **Docker** | Run the full stack (DB + backend) in containers via Docker Compose |

---

## Standard Setup (Native)

Run the backend and database directly on your machine with hot-reload via tsx.

### 1. Prerequisites

- Node.js >= 22
- npm (ships with Node.js)
- PostgreSQL 17 (local installation) — create a database named `cadence`

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

The template ships its secrets empty so nothing runs with a published value.
Fill them in before starting anything. At minimum, set:

- `DB_PASSWORD` — PostgreSQL password, URL-safe (generate with `openssl rand -hex 24`)
- `JWT_SECRET` — random string, minimum 32 characters (generate with `openssl rand -hex 64`)
- `DATABASE_URL` — only if you run the backend outside Docker Compose; uncomment the
  line in `.env.example` and insert the same `DB_PASSWORD` (percent-encode any
  character that is not URL-safe, or use a hex password)

See [CONFIGURATION.md](./CONFIGURATION.md) for the full reference.

### 4. Run database migrations

```bash
npm run db:migrate
```

### 5. Seed plan templates

```bash
npm run db:seed
```

### 6. Start the development server

```bash
npm run dev
```

The API is available at `http://localhost:3000/api/health` with tsx watch mode (restarts on file changes).

---

## Docker Setup (Containerized)

Run the entire stack in Docker containers — no local PostgreSQL needed.

### 1. Prerequisites

- Node.js >= 22
- npm (ships with Node.js)
- Docker (latest)

### 2. Clone & configure

```bash
git clone <repo-url>
cd cadence
cp .env.example .env
```

Edit `.env` — `.env.example` leaves `DB_PASSWORD` and `JWT_SECRET` empty on purpose, so generate and set both before `docker compose up` refuses to start (see Standard Setup step 3 for details).

### 3. Start the stack

```bash
docker compose up -d
```

This starts PostgreSQL, the backend API server, and the web Vite dev server.

### 4. Run database migrations

```bash
npm run db:migrate
```

### 5. Seed plan templates

```bash
npm run db:seed
```

The API is available at `http://localhost:3000/api/health`. The web app is available at `http://localhost:5173`.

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

The web app runs on port 5173. The Vite dev server proxies `/api` requests to `http://localhost:3000` (configurable via `VITE_API_PROXY_TARGET`).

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
