# CHANGELOG

## 2026-12-19 — Backend Foundation (`0.1.0`)

### Added
- Created standalone `backend/` package using Node.js, TypeScript (strict ESM `NodeNext`), Express 4, PostgreSQL (`pg`), Zod, `helmet`, and `cors`.
- Added centralized runtime configuration (`backend/src/config/env.ts`) and template (`backend/.env.example`).
- Added structured JSON logger with redaction (`backend/src/common/logger.ts`), shared `AppError` classes (`backend/src/common/errors.ts`), and response envelope helpers (`backend/src/common/response.ts`).
- Added security, request context (`X-Request-Id`), 404, and centralized error handling middleware (`backend/src/middleware/`).
- Added PostgreSQL pool/transaction client (`backend/src/database/client.ts`) and SQL migration runner (`backend/src/database/migrate.ts`).
- Added Express app factory (`backend/src/app.ts`), server bootstrap with graceful shutdown (`backend/src/server.ts`), health/readiness routes (`GET /health`, `GET /health/ready`), and `/api/v1` API router mount (`backend/src/routes/`).
- Added foundation test suite (`backend/tests/foundation/`) covering config, logger, database helpers, error handling, CORS, and health/readiness endpoints.
- Added `backend/README.md`, `backend/src/modules/README.md`, and project context docs (`docs/MEMORY.md`, `docs/DECISIONS.md`, `docs/TODO.md`, `docs/CHANGELOG.md`).

### Notes
- No business modules, domain tables, or feature APIs were added.
- Existing frontend files were not modified.
- Live PostgreSQL connectivity and migration execution against a running database remain pending until a PostgreSQL instance is available.
