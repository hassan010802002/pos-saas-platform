# Phase 4A — Verification status

## Implemented in this patch

- Migration template (to be placed in a CLI-generated timestamped migration) with two inventory tables, branch/tenant/vertical composite FKs, indexes, RLS, least-privilege grants, append-only movements, one-time opening-balance uniqueness, and database-maintained balances.
- Role-aware branch write helper for owner/admin/manager/inventory scope.
- Atomic balance upsert with a non-negative stock guard.
- Column-limited reorder-level update with a database guard against quantity/scope mutation.
- Authenticated API endpoints for RLS-filtered active branch discovery, branch stock, movement history, movement posting, and reorder-level changes.
- Retry-safe idempotency behavior for the same movement request.
- Shared-theme React inventory page and navigation entry.
- Unit tests for movement sign mapping and basic page/navigation behavior.

## Checks performed in this environment

- The SQL migration and verification script were reviewed statically for transaction boundaries, table creation, RLS, grants, policies, constraints, indexes, and triggers.
- Fixed the ledger-trigger/balance-guard interaction with a transaction-local internal flag. The flag is set only inside the private SECURITY DEFINER ledger trigger and reset before returning; normal client writes remain restricted to the `reorder_level` column.
- Fixed decimal precision checks to accept valid three-decimal values despite IEEE-754 representation noise and reject true fourth-decimal values.
- Separated inventory React Query cache entries by authenticated user ID to avoid carrying branch query results across account switches.
- Updated the CI branch filter to include `phase-4/**` feature branches.
- TypeScript/TSX transpile syntax check passed for all 13 patch source/test files with zero syntax diagnostics (this is not a semantic typecheck).
- CSS structure check passed for the new inventory stylesheet.
- The changed source files were inspected for imports, route wiring, DTO validation, caller-token forwarding, branch scope checks, and UI state/query keys.

## Not yet verified

- The migration has **not** been applied to Supabase.
- The SQL verification script has **not** been executed against PostgreSQL.
- Vitest, TypeScript workspace typecheck, Nest build, Vite build, formatting, and audit have **not** been run. The active container has Node.js 22.16.0 and no pnpm/workspace dependencies; the repo requires Node.js 26.14.0 and pnpm 12.25.1.
- No authenticated JWT/RLS integration test has run against multiple roles or tenants.
- No browser-driven test has run against the running API and database.
- This patch was not pushed to GitHub: creating the requested feature branch through the connected GitHub integration returned HTTP 403 (`Resource not accessible by integration`). No commit or PR was created.

## Release gate

This is a Phase 4A implementation patch, not a production release. Apply it to a feature branch, run the full checks, then apply the migration to the dedicated POS SaaS Supabase project only after the dry-run confirms the exact pending migration. Do not reset the database or alter existing tenant/catalog data.
