# Future Backend Modules

This directory holds future domain modules implemented one by one after the backend foundation.

Recommended structure per module (create only the layers a module actually needs):

```text
modules/
  <module-name>/
    <module>.routes.ts
    <module>.controller.ts
    <module>.service.ts
    <module>.repository.ts
    <module>.schema.ts
    <module>.types.ts
```

Register each new module's router in `src/routes/index.ts` under `apiRouter` (mounted at `API_PREFIX`, default `/api/v1`).

Future tenant-scoped modules must follow the PoultryMitra AI architecture rules:
- Resolve verified user, membership, role, and permissions server-side before accessing tenant data.
- Set transaction-local tenant context inside `database.withTransaction(...)` for PostgreSQL RLS enforcement.
- Use shared helpers from `src/common/`, `src/config/`, and `src/database/` instead of creating duplicates.
