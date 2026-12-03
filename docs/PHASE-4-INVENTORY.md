# Phase 4A — Inventory Ledger Foundation

> This document records the Phase 4A ledger baseline. The Phase 4B extension (branch transfers, cycle counts, approval-controlled adjustments, audit events, and UI/API integration) is documented separately in [PHASE-4B-INVENTORY-OPERATIONS.md](./PHASE-4B-INVENTORY-OPERATIONS.md).

## Delivery scope

This increment establishes the first operational inventory layer on top of the Phase 2 tenant/branch model and Phase 3 shared catalog. It does not yet make the product a production POS: sales/checkout, purchasing, transfer workflows, cycle-count sessions, valuation/costing, offline processing, and reporting remain later increments.

## Database model

### `public.inventory_stock_movements`

An append-only stock ledger. Each movement records its tenant, branch, business vertical, product, optional variant, signed quantity delta, movement type, idempotency key, actor, timestamp, and optional note.

Supported movement types in this increment:

- `opening_balance` — initial positive stock entry; only one opening balance is permitted for a tenant/branch/product/variant scope.
- `receipt` — positive stock receipt.
- `return` — positive stock returned into inventory.
- `adjustment_in` / `adjustment_out` — explicit positive or negative correction.
- `waste` — negative quantity for damaged/expired stock.

Sales, transfer, and count-adjustment movement types are intentionally not accepted yet. They will be added with their own atomic business workflows in later increments; direct table inserts cannot post those unimplemented operations.

### `public.inventory_stock_balances`

A transactionally maintained on-hand balance for each tenant/branch/product/variant scope. The unique scope constraint treats `variant_id IS NULL` as a distinct stable scope. The balance row is updated by the ledger insert trigger inside the same PostgreSQL transaction as the movement insert.

A check and conditional upsert prevent a movement from reducing stock below zero. The application never writes `quantity_on_hand` directly. Authenticated users receive only column-level UPDATE permission for `reorder_level`; a database trigger protects stock quantity, tenant, branch, product, variant, and movement timestamp fields.

## Security invariants

- Both public tables have RLS enabled. `anon` has no access.
- All inventory operations use the verified caller access token and publishable key through `SupabaseUserClientFactory`; no service-role key is used for tenant requests.
- Reads require active tenant membership, an enabled vertical, and access to the selected active branch.
- Writes require `owner`, `admin`, or an assigned-branch `manager` / `inventory` membership. Cashier and viewer roles are read-only.
- Tenant and branch scope are checked by database foreign keys and RLS policies, not trusted from browser-provided identifiers.
- The movement ledger has SELECT and INSERT grants only for authenticated users. UPDATE/DELETE are not granted; a mutation trigger rejects them as defense in depth.
- The balance table has SELECT and `UPDATE(reorder_level)` only. A row policy restricts threshold changes to inventory-managing roles assigned to the branch (or owner/admin).
- The balance-maintenance trigger is `SECURITY DEFINER` in the private schema with a fixed empty `search_path`; execution is revoked from client roles. It can only be reached from a validated ledger insert trigger.
- An idempotency key unique within a tenant prevents retries from applying the same movement twice. A repeated key with a different payload is rejected.

## API

All endpoints require a valid Supabase access token and are tenant-scoped:

| Method | Route                                                                                     | Purpose                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/v1/tenants/:tenantId/inventory/branches`                                            | List active branches visible to the caller through branch RLS (tenant-wide for owner/admin, assigned branches for other memberships) |
| GET    | `/api/v1/tenants/:tenantId/inventory/stock?branchId=...&vertical=restaurant`              | List tracked products and variant balances for an authorized branch                                                                  |
| GET    | `/api/v1/tenants/:tenantId/inventory/movements?branchId=...&vertical=restaurant&limit=30` | List the most recent branch movements                                                                                                |
| POST   | `/api/v1/tenants/:tenantId/inventory/movements`                                           | Post a receipt, return, opening balance, adjustment, or waste movement                                                               |
| PATCH  | `/api/v1/tenants/:tenantId/inventory/balances/:balanceId/reorder-level`                   | Update only the low-stock threshold                                                                                                  |

`POST movements` accepts a positive quantity with at most three decimal places. The API derives the signed quantity delta from the selected movement type and direction. The database validates the product/variant state and enforces the sign and non-negative stock invariant. When a product has active variants, stock is recorded against the exact selected variant; products without active variants use the product-level balance.

## Web workspace

The new Inventory workspace uses the shared site theme and component vocabulary. Query-cache keys include the authenticated user ID as well as tenant/branch filters, preventing one signed-in account from reusing another account's cached branch list after an account switch. It provides:

- A branch and vertical selector populated from the authenticated branch endpoint. PostgreSQL RLS returns every active tenant branch to owner/admin and only assigned active branches to manager/inventory/member roles.
- Searchable inventory items and a low-stock filter.
- Current on-hand quantity, unit, last movement, and configurable reorder threshold.
- An inventory movement form for receipts, returns, opening balances, adjustments, and waste.
- Recent movement history with signed quantities and notes.
- Read-only presentation for cashier/viewer memberships; inventory write controls are available to owner/admin/manager/inventory roles.

## Known scope limits

- Branch-to-branch transfers are not exposed yet. They must be implemented as one atomic paired ledger operation, not two independent browser requests.
- Cycle counting is not exposed yet. It requires a count-session/snapshot model and reconciliation rules to avoid treating a count as a blind adjustment.
- No purchase orders, suppliers, receiving documents, inventory valuation, FIFO/weighted-average costing, or accounting journal integration yet.
- Sales/returns are not connected to inventory. When POS sales are added, their stock deduction must be atomic with order posting and idempotent across retries.
- Offline stock writes are not enabled. Stock/financial conflicts must not use blind last-write-wins.
- `GET stock` is bounded to at most 200 tracked catalog products per request in this first increment; pagination is a follow-up before very large catalogs.
- Reorder levels can be changed only after a balance row exists (i.e., after the first stock movement for that scope).

## Safe rollout

1. Review the patch diff and keep `.env` / secrets out of Git.
2. Use Node.js 26.14.0 and pnpm 12.25.1.
3. Run the workspace tests, typechecks, and builds listed in `README-APPLY.md`.
4. Confirm the linked Supabase ref is `wfgytxqaddbgfulqyacd`, then run `supabase migration list`.
5. Create the migration file using the installed CLI: `supabase migration new phase_4_inventory_ledger`, then copy the contents of `supabase/migration-templates/phase_4_inventory_ledger.sql` into the timestamped file the CLI created. Verify its timestamp is newer than Phase 3.
6. Run `supabase db push --linked --dry-run`; verify only the new `phase_4_inventory_ledger` migration is pending.
7. Run `supabase db push --linked` only after local/CI checks pass.
8. Execute `supabase/tests/phase_4_inventory_schema.test.sql` against the intended project.
9. Test with multiple real Auth users: owner/admin, assigned manager, assigned inventory, unassigned inventory, cashier, viewer, and a user belonging to multiple tenants.
10. Verify duplicate request replay, cross-tenant/branch denial, insufficient-stock rollback, one-time opening balance, and immutability of movement/balance quantities.

Do not label this increment production-ready until actual Supabase migration, authenticated API integration, multi-role RLS tests, full workspace CI, and browser tests all pass.
