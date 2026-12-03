# Remaining implementation roadmap

This roadmap keeps the shared multi-tenant commerce core ahead of restaurant/retail-specific flows. Each phase is released only after database, API, UI, security, and automated checks for that phase pass.

## Phase 4 — Inventory

### 4A — Delivered as this patch

- Branch-level product/variant balances.
- Append-only stock movement ledger.
- Opening balance, receiving, returns, adjustments, waste.
- Atomic balance application, no-negative-stock enforcement, idempotency.
- Reorder thresholds and low-stock view.

### 4B — Next inventory increment

- Atomic branch-to-branch transfers with paired outgoing/incoming ledger rows.
- Cycle-count sessions with a frozen/recorded snapshot and reconciliation, not blind updates.
- Inventory audit and approvals for high-impact corrections.
- Better pagination for large catalogs and optional stock movement filters/export.

## Phase 5 — Pricing, orders, and POS

- Complete price management endpoints and screens for tenant/vertical/currency/effective dates and branch overrides.
- Server-owned cart validation and price snapshots on each order line.
- Order lifecycle, item modifiers, taxes/discounts, cancellation and returns.
- Cash sessions, opening/closing counts, cash movements, shift ownership.
- Atomic sale posting that creates the order and inventory deduction in one transaction boundary, with idempotency and no negative stock.
- Restaurant and retail adapters on the shared order core rather than duplicated order schemas.

## Phase 6 — Payments and reconciliation

- Payment methods and split tender.
- Payment intents/attempts with idempotency and provider adapters.
- Verified payment webhooks, refund lifecycle, chargeback states, settlement and reconciliation records.
- Do not store raw card data; tokenize through supported providers.

## Phase 7 — Offline-first operations

- IndexedDB/Dexie local catalog and branch-scoped snapshots.
- Durable outbox with stable operation IDs and payload schema versions.
- Cursor-based synchronization, server acknowledgement and replay protection.
- Explicit conflict handling for stock, orders and payments; no blind last-write-wins for financial or inventory operations.

## Phase 8 — Background processing and printing

- Transactional outbox/event publication.
- BullMQ worker consumers with deduplication, bounded retries, backoff and dead-letter handling.
- Receipt/production print jobs and printer routing as separate consumers from order commit.
- Observability for queue latency, retries, failures and delivery status.

## Phase 9 — Reporting and analytics

- Tenant/branch-scoped daily sales, payments, inventory, product mix and cash reports.
- Query/read models and appropriate indexes; avoid making operational tables handle heavy report queries.
- CSV exports and date/branch/vertical filters with access checks.

## Phase 10 — Production hardening

- End-to-end role and tenant isolation tests, adversarial RLS tests and API authorization tests.
- Load testing, query-plan review, pagination, rate limits and request budgets.
- Backups/restore drills, migration rollback/recovery procedures, alerting and dashboards.
- Deployment environments, secret management, security headers, dependency audit and operational runbooks.

## Acceptance rule

A phase is not considered complete just because its screen exists. It must include its database schema and constraints, RLS/least-privilege grants, API validation, tenant/branch authorization, UI states and accessibility, unit/integration tests, CI results, and a successful verification against the intended Supabase project.
