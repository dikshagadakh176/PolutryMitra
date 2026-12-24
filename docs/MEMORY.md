# PROJECT MEMORY

## Current State

- Backend foundation status: **Complete** (awaiting local PostgreSQL instance to verify live DB connectivity and migrations)
- Current implementation phase: **Foundation Complete — Ready for Module-by-Module Development**
- Selected backend stack: **Node.js (`>=20.11.0`, local `v26.15.1`) + TypeScript (ESM `NodeNext`) + Express 4 (`^4.21.2`) + PostgreSQL (`pg`) + Zod + `helmet` + `cors` + `node:test`**

## Completed

- Standalone backend project initialized at `backend/` with `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.test.json`, `.env.example`, `.gitignore`, and `README.md`
- Centralized Zod-validated runtime configuration (`backend/src/config/env.ts`) with startup error reporting and DB URL password redaction
- Structured JSON logger (`backend/src/common/logger.ts`) with configurable log levels, child bindings, and sensitive field redaction
- Shared error classes (`backend/src/common/errors.ts`) and standardized API success/error envelope helpers (`backend/src/common/response.ts`)
- Security (`helmet` + strict CORS allowlist), request ID correlation & lifecycle logging, and centralized 404/error handling middleware (`backend/src/middleware/`)
- PostgreSQL pool client, transaction wrapper, health check (`backend/src/database/client.ts`), and SQL migration runner (`backend/src/database/migrate.ts`)
- Separated Express app factory (`backend/src/app.ts`) and server bootstrap with `SIGINT`/`SIGTERM` graceful shutdown (`backend/src/server.ts`)
- Root health probes (`GET /health` liveness, `GET /health/ready` readiness) and extensible versioned API router mounted at `/api/v1` (`backend/src/routes/`)
- Deterministic foundation test suite (`backend/tests/foundation/`, 19/19 passing)
- Verified `npm run typecheck`, `npm run build`, `npm test`, and live compiled `dist/server.js` probes

## In Progress

- None (foundation scope is complete)

## Important Decisions

- See [DECISIONS.md](./DECISIONS.md) for ADRs covering standalone `backend/` package, `pg` over ORM, `/api/v1` prefix, standardized response envelope, root health/readiness probes, and `node:test` + `tsx` test runner

## Important Constraints

- Follow modular monolith architecture in `public/assets/aistudio/PoultryMitra_AI_System_Architecture_b1bf09f4.pdf`
- Multi-tenancy must use shared schema + `tenant_id` + PostgreSQL RLS (enforced via transaction-local tenant context inside future tenant-aware transactions with a non-owner runtime DB role without `BYPASSRLS`)
- Frontend files in root (`src/`, `package.json`) remain untouched during backend foundation work
- Do not implement business modules, domain schemas, or feature APIs until explicitly requested one by one
- All health/risk alerts in future modules must remain explainable and advisory (no medical diagnosis or prescriptions)

## Known Issues

- **External dependency blocker:** No PostgreSQL server, `psql`, `pg_isready`, or Docker binary is installed/reachable in this local environment (`connect ECONNREFUSED 127.0.0.1:5432`). Live DB connectivity (`GET /health/ready` returning `200`) and `npm run db:migrate` / `npm run db:status` execution against PostgreSQL could not be verified yet.
- Inside the Windows sandbox, loopback TCP tests hit `EACCES`; running `npm test` with local loopback allowed passes all 19/19 tests.
- `npm install` reported 1 high severity vulnerability in transitive dependencies and 1 skipped install script (`esbuild@0.28.2` postinstall — `tsx` still runs cleanly).

## Next Actions

- Provision a local or dev PostgreSQL instance, configure `backend/.env` from `backend/.env.example`, and verify `GET /health/ready` returns `200` and `npm run db:status` succeeds
- Begin individual business module implementation only when explicitly requested (recommended first modules per system architecture: Identity/Authentication, then Tenant/Membership & RBAC, followed by Farm/Shed and Batch)

## Important Files

- `backend/package.json` — Backend manifest, scripts, and dependencies
- `backend/.env.example` — Foundation environment configuration template
- `backend/README.md` — Setup, configuration, API conventions, database, testing, and module guide
- `backend/src/config/env.ts` — Centralized runtime config loader & validation
- `backend/src/database/client.ts` — PostgreSQL pool client, `withTransaction`, and `checkConnection`
- `backend/src/database/migrate.ts` — Lightweight SQL migration runner (`schema_migrations`)
- `backend/src/common/errors.ts` — Operational `AppError` hierarchy
- `backend/src/common/logger.ts` — Structured JSON logger with secret redaction
- `backend/src/common/response.ts` — Standardized `sendSuccess` / `sendError` response envelopes
- `backend/src/middleware/security.ts` — `helmet` + strict CORS allowlist
- `backend/src/middleware/requestContext.ts` — `X-Request-Id` correlation & HTTP logging
- `backend/src/middleware/errorHandler.ts` — 404 and centralized error handler
- `backend/src/routes/health.routes.ts` — `GET /health` and `GET /health/ready`
- `backend/src/routes/index.ts` — Central route registration and `/api/v1` router mount
- `backend/src/modules/README.md` — Convention for adding future business modules
- `backend/src/app.ts` — Express app factory (importable for tests)
- `backend/src/server.ts` — Process entry point and graceful shutdown
- `public/assets/aistudio/PoultryMitra_AI_System_Architecture_b1bf09f4.pdf` — Authoritative system architecture reference
