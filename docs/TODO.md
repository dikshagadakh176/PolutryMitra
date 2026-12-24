# PROJECT TODO

## Completed — Backend Foundation
- [x] Standalone `backend/` structure, package configuration, and TypeScript configs
- [x] Centralized Zod-validated environment configuration and `.env.example`
- [x] Structured JSON logger with sensitive field redaction
- [x] Shared error hierarchy and standardized API response envelopes
- [x] Security middleware (`helmet`, strict CORS), request ID correlation, and error handler
- [x] PostgreSQL client pool, transaction helper, health check, and SQL migration runner
- [x] App factory (`src/app.ts`), server bootstrap (`src/server.ts`), and graceful shutdown
- [x] Health (`GET /health`), readiness (`GET /health/ready`), and `/api/v1` router foundation
- [x] Foundation test suite (19/19 passing), typecheck, build, and live smoke probe
- [x] `backend/README.md`, `docs/MEMORY.md`, `docs/DECISIONS.md`, `docs/CHANGELOG.md`

## Blocked / Environment Prerequisite
- [ ] Install/start PostgreSQL locally (or point `DATABASE_URL` to a dev instance) and verify `GET /health/ready` returns `200` and `npm run db:status` succeeds

## Pending — Future Business Modules (Deferred)
- [ ] Identity & Authentication (register, login, Argon2id, JWT + rotating refresh, recovery)
- [ ] Tenant, Membership, Roles/RBAC & PostgreSQL RLS context middleware
- [ ] Farm & Shed management
- [ ] Batch lifecycle management
- [ ] Daily operational logs (feed, water, mortality, weight samples, idempotency, corrections)
- [ ] Health events, vaccinations & medications history
- [ ] Performance metrics (mortality %, avg weight, FCR with data completeness checks)
- [ ] Explainable rule-based alerts & notifications
- [ ] Batch expenses, sales & financial summaries
- [ ] Inventory, feed stock, suppliers & purchase orders
- [ ] Reports & CSV/PDF exports (with async outbox/queue/workers)
- [ ] Advisor consent-based sharing & team invitations
- [ ] Immutable audit trail
- [ ] Platform administration & support access controls
- [ ] Subscription & billing (feature-gated)
