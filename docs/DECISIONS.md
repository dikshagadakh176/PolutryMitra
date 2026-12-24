# ARCHITECTURE DECISIONS

## ADR-001: Standalone `backend/` Package
- **Decision:** Initialize `backend/` as an independent ESM TypeScript package (`package.json`, `package-lock.json`, `tsconfig.json`) rather than mixing backend dependencies into the root Vite frontend package.
- **Reason:** Keeps frontend and backend install, build, typecheck, and deployment lifecycles cleanly decoupled while matching Express 4 (`^4.21.2`) already used in the repository.

## ADR-002: Express 4 Modular Monolith
- **Decision:** Use Express 4 with modular feature folders under `backend/src/modules/` registered via `backend/src/routes/index.ts`.
- **Reason:** Matches `PoultryMitra_AI_System_Architecture_b1bf09f4.pdf` (modular monolith MVP) and avoids Express 5 compatibility surprises.

## ADR-003: PostgreSQL Driver (`pg`) and Lightweight SQL Migration Runner
- **Decision:** Use `pg` directly with explicit `Pool`, `withTransaction`, and a minimal `schema_migrations` SQL runner (`src/database/migrate.ts`) instead of adding a heavy ORM.
- **Reason:** Provides direct control over PostgreSQL Row-Level Security (RLS) transaction-local context (`set_config('app.tenant_id', ..., true)`), predictable SQL, and zero premature schema generation.

## ADR-004: API Prefix and Standardized Response Envelope
- **Decision:** Mount future business modules under `API_PREFIX` (default `/api/v1`). Keep liveness/readiness probes at root (`GET /health`, `GET /health/ready`). Use `{ success: true, data, meta }` and `{ success: false, error: { code, message, details? }, meta }` envelopes across handlers.
- **Reason:** Separates container orchestrator probes from versioned API routes and gives future modules and the React frontend one predictable contract.

## ADR-005: `node:test` + `tsx` for Foundation Testing
- **Decision:** Use Node's built-in `node:test` and `node:assert/strict` executed via `node --import tsx --test`.
- **Reason:** Fast, zero extra test-framework dependencies, native ESM/TypeScript support, and clean integration with `createApp()` on ephemeral HTTP ports.

## ADR-006: Built-in Structured JSON Logger
- **Decision:** Implement a small zero-dependency JSON logger (`src/common/logger.ts`) with level filtering, child context bindings, `Error` serialization, and key-based redaction.
- **Reason:** Meets architecture observability requirements (request ID correlation, structured logs, no secrets in logs) without extra logging dependencies.

## ADR-007: Database Boot Policy
- **Decision:** Always run a real `SELECT 1` database check on boot. In `production` (or when `DATABASE_REQUIRED_ON_BOOT=true`), fail fast and exit if PostgreSQL is unreachable. In local `development`/`test`, log a clear warning and keep `/health` available while `/health/ready` accurately reports `503 DATABASE_UNAVAILABLE`.
- **Reason:** Prevents silent broken deployments in production while allowing local foundation startup and liveness verification when PostgreSQL is not running yet.
