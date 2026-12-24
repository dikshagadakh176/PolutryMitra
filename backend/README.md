# PoultryMitra AI — Backend Foundation

## Overview

This directory contains the shared backend foundation for PoultryMitra AI, built as a tenant-aware modular monolith foundation aligned with [PoultryMitra_AI_System_Architecture_b1bf09f4.pdf](../public/assets/aistudio/PoultryMitra_AI_System_Architecture_b1bf09f4.pdf).

It currently provides:

- Centralized, Zod-validated runtime configuration
- Separated Express application construction (`src/app.ts`) and process startup/shutdown (`src/server.ts`)
- PostgreSQL connection pooling, transaction helper, and health check client (`pg`)
- Lightweight SQL migration runner (`schema_migrations` tracking table)
- Security middleware (`helmet` headers and strict CORS allowlist)
- Request ID correlation and structured JSON request logging
- Centralized error handling and consistent API response envelopes
- Liveness (`GET /health`) and readiness (`GET /health/ready`) endpoints
- Versioned API router mounted at `API_PREFIX` (default `/api/v1`) ready for future modules
- Automated foundation tests using Node's built-in test runner (`node:test`)

No business modules, domain tables, or feature APIs are implemented yet.

## Technology Stack

- **Runtime:** Node.js `>=20.11.0` (verified locally on `v26.15.1`)
- **Language:** TypeScript (strict ESM, `NodeNext`)
- **Framework:** Express `4.21.x`
- **Database:** PostgreSQL (`pg` driver)
- **Validation:** Zod
- **Security:** `helmet`, `cors`
- **Dev Runner & Tests:** `tsx`, `node:test`, `node:assert/strict`

## Directory Structure

```text
backend/
  src/
    config/
      env.ts                 # Centralized Zod-validated runtime configuration
    database/
      client.ts              # pg Pool lifecycle, query/transaction helpers, health check
      migrate.ts             # SQL migration runner (up / status)
    common/
      errors.ts              # Foundation AppError classes
      logger.ts              # Structured JSON logger with redaction
      response.ts            # Standardized API success/error envelope helpers
    middleware/
      security.ts            # Helmet headers and strict CORS allowlist
      requestContext.ts      # X-Request-Id correlation and request lifecycle logging
      errorHandler.ts        # 404 notFoundHandler and centralized error handler
    routes/
      health.routes.ts       # GET /health and GET /health/ready
      index.ts               # Central route registration & /api/v1 router
    modules/
      README.md              # Organization convention for future modules
    app.ts                   # Express app factory (importable by tests)
    server.ts                # Bootstrap, DB check, listener, SIGINT/SIGTERM shutdown
  tests/
    foundation/              # Deterministic foundation tests
  .env.example               # Foundation environment template
  package.json
  tsconfig.json              # Build configuration (src -> dist)
  tsconfig.test.json         # Typecheck configuration (src + tests)
```

## Prerequisites

- Node.js `>=20.11.0` and npm
- PostgreSQL instance (required for `GET /health/ready` to report `200`, `DATABASE_REQUIRED_ON_BOOT=true`, production startup, and running migrations)

## Installation

From the repository root:

```bash
cd backend
npm install
```

## Configuration

Copy `.env.example` to `.env` inside `backend/` and adjust values for your environment:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Key settings:

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` | `0.0.0.0` | HTTP bind host |
| `PORT` | `4000` | HTTP bind port |
| `SERVICE_NAME` | `poultrymitra-backend` | Reported in logs and health probes |
| `API_PREFIX` | `/api/v1` | Prefix for future business module routes |
| `LOG_LEVEL` | `info` (`silent` in `test`) | `debug`, `info`, `warn`, `error`, or `silent` |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowlist (`*` forbidden in production) |
| `TRUST_PROXY` | `false` | Set `true` behind a single reverse proxy |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Max graceful shutdown window before forced exit |
| `DATABASE_URL` | _required_ | Valid `postgres://` or `postgresql://` URL |
| `DATABASE_SSL` | `false` | Enable TLS with certificate verification |
| `DATABASE_POOL_MAX` | `10` | Max pooled PostgreSQL connections |
| `DATABASE_IDLE_TIMEOUT_MS` | `30000` | Idle client timeout |
| `DATABASE_CONNECTION_TIMEOUT_MS` | `5000` | Connection attempt timeout |
| `DATABASE_REQUIRED_ON_BOOT` | `false` (`true` in `production`) | Exit on startup if PostgreSQL is unreachable |

## Running Locally

```bash
# Development server with auto-reload
npm run dev

# Production build and start
npm run build
npm start
```

Available verification endpoints:

- `GET /health` — liveness probe (`200 OK` when the process is responsive)
- `GET /health/ready` — readiness probe (`200 OK` when PostgreSQL responds to `SELECT 1`, `503 Service Unavailable` otherwise)

## API Conventions

- **API prefix:** `/api/v1` (configurable via `API_PREFIX`)
- **Correlation header:** `X-Request-Id` (preserved when valid or generated as UUID v4)
- **Success envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "meta": { "requestId": "..." }
  }
  ```
- **Error envelope:**
  ```json
  {
    "success": false,
    "error": {
      "code": "NOT_FOUND",
      "message": "Route GET /api/v1/unknown not found"
    },
    "meta": { "requestId": "..." }
  }
  ```
  Optional `details` is included when provided by operational errors. Unexpected `500` errors never leak internal messages or stack traces to clients.

## Database

The foundation uses `pg.Pool` via `createDatabaseClient(config.database, logger)` with:

- `query<T>(text, values)` for parameterized SQL
- `withTransaction(fn)` for atomic `BEGIN`/`COMMIT`/`ROLLBACK` execution with guaranteed client release
- `checkConnection()` for real `SELECT 1` readiness probing
- `close()` for idempotent pool shutdown

Future tenant-scoped modules should layer transaction-local RLS context (`set_config('app.tenant_id', ..., true)`) on top of `withTransaction` using a non-owner runtime DB role without `BYPASSRLS`.

### Migrations

Place ordered SQL files in `src/database/migrations/` (for example, `0001_initial_auth.sql`) when individual modules introduce schemas.

```bash
# Apply pending migrations
npm run db:migrate

# Check applied and pending migrations
npm run db:status
```

No business migrations exist yet. The runner creates `schema_migrations` automatically on `up`.

## Testing & Verification Commands

```bash
npm test            # Run foundation tests once
npm run test:watch  # Run foundation tests in watch mode
npm run typecheck   # Type-check src/ and tests/
npm run lint        # Run TypeScript check (noEmit)
npm run build       # Compile TypeScript from src/ to dist/
npm run clean       # Remove dist/
```

## Future Modules

Add new domain modules under `src/modules/<module-name>/` following the convention in `src/modules/README.md`, then register the module router inside `src/routes/index.ts` on `apiRouter` (mounted at `API_PREFIX`). Reuse `src/config/env.ts`, `src/database/client.ts`, `src/common/errors.ts`, `src/common/logger.ts`, and `src/common/response.ts`.
