# Phase 3 — Verification and release status

## What was checked in this patch

- Reviewed the repository source at commit `bee9b74778a244f5b9789c6e16f8755eb9e02e5f74e35ffe1d7a1f276ebbbe31` on `main` before preparing the patch.
- Confirmed the dedicated Supabase Cloud project is `wfgytxqaddbgfulqyacd`, PostgreSQL 17.12, and that the remote migration history still contains only the two Phase 2 migrations when this patch was prepared.
- Confirmed the tenant foundation data is present; this patch is additive and does not modify existing tenant, membership, branch, or Auth records.
- Ran TypeScript `transpileModule` syntax diagnostics over every changed API/Web `.ts` and `.tsx` file: zero syntax diagnostics. This is a syntax check only, not a typecheck or application build.
- Reviewed the SQL migration for transaction boundaries, RLS on all eight public catalog tables, least-privilege grants, composite tenant/vertical foreign keys, supporting indexes, and explicit function/trigger permissions.
- Added a database verification script that checks RLS, table grants, policy presence, RPC exposure, supporting indexes, extensions, temporal-price exclusion constraint, and required triggers.

## Not yet verified

The following checks have **not** been run and remain release gates:

1. The migration has not yet been applied to the Cloud project. The repository patch must be installed and reviewed first so the local migration history and deployed schema do not drift.
2. The complete workspace `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, `pnpm -r test`, `pnpm -r build`, `pnpm format:check`, and `pnpm audit` have not run in this environment. The repository's required runtime is Node.js 26.14.0 with pnpm 12.25.1; this build container does not have that runtime, workspace dependencies, or pnpm installed.
3. GitHub Actions has not passed on the patched workflow. The latest observed run failed during checkout before installing dependencies (`fatal: couldn't find remote ref ...`). The CI patch switches to the triggering Git ref, fetches full history, verifies `GITHUB_SHA`, and updates the action releases; it still needs a new push/run to establish the result.
4. JWT-level, multi-user RLS behavior and browser-to-API integration must be tested after migration deployment with real Supabase Auth users. The included SQL verification script is a schema/privilege check, not a replacement for those tests.

## Safe rollout order

1. Extract this patch into the repository root and review the resulting diff. Keep the root `.env` out of Git.
2. Run the local workspace checks listed above. Fix any environment/build issue before applying the Cloud migration.
3. Confirm the linked Supabase project ref is exactly `wfgytxqaddbgfulqyacd`, then check migration history and apply `20261202170000_phase_3_catalog_foundation` once. Never use the legacy POS/printing project ref `rczrpinafwufowltfoym`.
4. Run `supabase/tests/phase_3_catalog_schema.test.sql` against the new project using a trusted SQL session.
5. Run real authenticated tests for two tenants, unsupported verticals, inactive categories/branches, cashier/viewer read-only access, manager branch scope, owner/admin tenant-wide scope, duplicate SKU/barcode concurrency, category cycles, category archival, and overlapping price windows.
6. Verify category creation, product creation with category links, product listing/search/pagination, product updates, and variant creation from the browser.

Do not call Phase 3 production-ready until the local build, GitHub Actions run, Cloud migration, database checks, and Auth/JWT integration gates all pass.
