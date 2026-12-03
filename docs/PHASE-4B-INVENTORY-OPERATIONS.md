# Phase 4B — Inventory Operations

## Delivered scope

- **Branch transfers:** one PostgreSQL RPC creates a transfer document and posts paired `transfer_out` / `transfer_in` ledger entries in a single transaction. Both branches must be manageable by the actor, both balance scopes are advisory-locked in deterministic order, and the operation is tenant-idempotent.
- **Cycle counts:** a count session freezes the active tracked product/variant scope and the balance snapshot. The creator records counted quantities and submits the session. A different owner/admin/assigned manager reviews it. Approval locks all scopes, rejects stale stock or catalog snapshots, and posts only the count deltas through the immutable ledger.
- **Manual adjustment approvals:** users submit a signed quantity request with a mandatory reason. A different owner/admin/assigned manager approves or rejects it. The ledger is changed only on approval.
- **Audit trail:** transfer, count, and adjustment events are append-only and visible only through tenant/branch RLS.
- **Workspace UI:** transfer creation/history, cycle-count sessions and lines, approval queue, audit history, and CSV movement export.
- **API:** tenant-scoped NestJS routes use the caller's Supabase access token. All writes call narrow RPCs; the API never uses a service-role key.

## Database safety

The migration extends the Phase 4A ledger and preserves the separate negative-movement balance fix already present in the database history. It replaces the existing movement type/sign checks (rather than attempting to add duplicate constraint names), adds composite tenant/branch/product constraints, RLS read policies, and narrow authenticated RPC grants. Client roles cannot directly insert transfer or count adjustment movement types, and audit events cannot be updated or deleted.

## Verification and rollout

1. Confirm the linked project ref is `wfgytxqaddbgfulqyacd`.
2. Run `supabase migration list` and confirm the Phase 4B migration is the only pending migration.
3. Run `supabase db push --linked --dry-run`; review the exact SQL before applying.
4. Apply only after code review: `supabase db push --linked`.
5. Run `supabase/tests/phase_4b_inventory_schema.test.sql`.
6. Exercise two or more real Auth users: owner/admin, assigned manager, inventory operator, unassigned branch user, cashier/viewer, and cross-tenant user.
7. Verify transfer rollback on insufficient source stock; duplicate idempotency replay; self-approval denial; stale count rejection after any ledger/catalog change; count approval atomicity; audit immutability; and CSV branch isolation.

## Current status

The migration is staged locally only. It has **not** been applied to the linked Supabase project. API and UI code are included in the patch, but full semantic typecheck, workspace tests/build, SQL execution, authenticated RLS integration, and browser verification still require the project's supported Node.js 26.14.0 / pnpm 12.25.1 environment. Do not mark this increment production-ready until those gates pass.
