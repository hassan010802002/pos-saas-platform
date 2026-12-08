# POS SaaS Platform — Project Intelligence Report

**Report date:** 2026-12-06
**Repository:** `pos-saas-platform` (pnpm monorepo, branch `main`, HEAD `73b8b89`)
**Method:** Full source read of every application, package, migration, test and configuration file; baseline execution of install/typecheck/lint/test/build/format/audit; Git history review. No claim below is inferred from documentation alone — where documentation and code disagree, code wins and the disagreement is called out.

---

## HEADLINE FINDINGS

The fifteen findings that should drive every subsequent decision.

1. **The foundation is genuinely strong; the product surface is genuinely absent.** The database layer is high-quality, production-grade work — advisory-locked balance updates, append-only ledgers, immutable balances, `with check` on every write policy, `SECURITY DEFINER` helpers with `set search_path = ''`, and tenant scope validated _inside_ the RPCs. But the product is a multi-tenant catalog + inventory ledger with **no orders, no checkout, no payments, no restaurant operations, no retail operations, and no offline engine**. That is not a "40% complete POS"; it is a complete platform _foundation_ plus two completed bounded domains.

2. **The database contains four tables the application never touches.** `catalog_prices`, `catalog_modifier_groups`, `catalog_modifier_options`, and `catalog_branch_availability` are fully migrated, indexed and RLS-protected — and have **zero API endpoints and zero UI**. Pricing and modifiers are database-only capabilities. This is the single largest "already paid for, not yet delivered" asset in the repo.

3. **No authenticated integration test has ever been executed against a live database.** `docs/PHASE-4-VERIFICATION-RESULTS.md` states plainly: the migration "has **not** been applied to Supabase", the SQL verification script "has **not** been executed against PostgreSQL", and "No authenticated JWT/RLS integration test has run against multiple roles or tenants." The three `supabase/tests/*.test.sql` files are **never run by CI** and have **no runner script**. Every RLS and tenant-isolation claim in this repository is currently static-review-only.

4. **RLS tenant isolation is sound — this is the strongest part of the system.** Every write policy carries a `with check`; every read policy is scoped by `private.has_active_tenant_membership(tenant_id)` plus branch/vertical helpers; helper functions are `SECURITY DEFINER` with `set search_path = ''`; and the `SECURITY DEFINER` RPCs re-validate tenant scope via `private.can_manage_inventory_branch(p_tenant_id, …)` even though they accept `p_tenant_id` as a parameter. I found **no cross-tenant read or write path**. This must be preserved at all costs.

5. **`pnpm -r lint` is broken and CI does not run it.** `apps/api/package.json` declares `"lint": "eslint \"src/**/*.ts\""` but `eslint` is **not a dependency** — the command fails with `'eslint' is not recognized`. `apps/web` and `apps/worker` ship placeholder `echo` scripts. GitHub Actions runs `typecheck`, `test`, `build`, `audit` — **never `lint`**. So the repo has had zero static analysis for its entire life and the CI workflow cannot detect that.

6. **`pnpm format:check` fails on 5 files — exactly the 5 files with uncommitted working-tree changes.** The user's in-progress CSS refinement work (`apps/web/src/styles.css` + 4 feature stylesheets, +1,192 lines) has never been formatted. This is the only failing check attributable to working state rather than to the repository's own defects.

7. **The web app has no router.** `react-router-dom` is a dependency and `<BrowserRouter>` is mounted in `apps/web/src/main.tsx:24`, but **no `<Routes>`/`<Route>` exists anywhere**. Navigation is `useState<PageId>` in `apps/web/src/app/App.tsx:43`. Consequences: no deep links, no URL state, **navigation lost on refresh**, no route-level code splitting, no per-route auth guards.

8. **Tailwind v4 is installed, wired into Vite, and imported — and used exactly zero times.** `@tailwindcss/vite` is in `vite.config.ts:6`, `@import 'tailwindcss'` is in `styles.css:2`, yet a search for any utility class across `apps/web/src` returns **no matches**. Only Tailwind's Preflight reset is active. The dependency is pure weight.

9. **The frontend ships a 712-line orphaned duplicate inside the `auth` feature folder.** `apps/web/src/features/auth/inventory-page.tsx` is an earlier inventory implementation that was superseded by `apps/web/src/features/inventory/inventory-page.tsx`. It is imported by nothing, yet it is in the `tsconfig` build graph and is bundled into the production chunk.

10. **164 distinct hardcoded hex colours across ~5,513 lines of hand-written CSS**, while a `:root` token block with ~30 tokens already exists (`styles.css:14-50`). The token system is defined and then bypassed everywhere. There are also **18 different breakpoint values** — there is no breakpoint scale.

11. **CSV movement export silently truncates to 100 rows.** `InventoryService.exportMovements` (`apps/api/src/inventory/inventory.service.ts:665-695`) calls `listMovements(…, { limit: 100 })` once and exports that single page. A tenant with 50,000 movements exports 100 and receives no warning that data was omitted.

12. **`listStock` filters after it paginates.** The `lowStockOnly` filter is applied to the already-fetched page (`inventory.service.ts:253`), so a low-stock page can legitimately return zero rows while `hasMore` is `true`, and `nextCursor` points past rows the user will never see. Pagination correctness is broken for that filter.

13. **`listStock` paginates by product but returns variant-expanded rows.** The query is `order('id').gt('id', cursor).limit(pageSize + 1)` over `catalog_products`, then each product expands into one row per active variant (`inventory.service.ts:213-251`). A page of 50 products can therefore return several hundred rows. `pageSize` is not the row count.

14. **The background worker is a five-line stub.** `apps/worker/src/startup.ts` is 5 lines that print a message. There is no Redis connection, no BullMQ queue, no processor. `bullmq` and `ioredis` are declared dependencies with **no usage**. The README and `docs/README.md` both state this honestly — that honesty should be preserved.

15. **Two unused security dependencies and one missing control.** `@nestjs/throttler` is declared in `apps/api` but never imported: **there is no rate limiting anywhere**, despite it being an explicit platform requirement. Separately, `dexie`, `zustand`, `react-hook-form`, `@hookform/resolvers` and `zod` are declared in `apps/web` and used by nothing — `dexie` in particular signals an offline engine that was never built.

---

## A. PRODUCT OVERVIEW

### Purpose

A multi-tenant SaaS point-of-sale platform serving two business verticals — **restaurant** and **retail** — where each tenant may operate multiple branches, users, roles, devices and stock locations.

### Target users

Tenant owners and administrators (tenant/branch/role administration), managers (catalog and inventory management), and operational staff (cashiers, waiters, kitchen). Only the first two groups exist in the product today.

### Business model

Multi-tenant SaaS. A tenant owns branches; a user holds a membership in a tenant with a role (`owner`, `admin`, `manager`, and role values defined in `public.tenant_memberships`); a membership may be scoped to specific branches via `branch_memberships`. Vertical support is per-tenant via `tenants.enabled_verticals`.

### Core capabilities **as actually implemented**

1. Tenant onboarding, membership and branch structure.
2. Catalog: categories, products, variants, product↔category links.
3. Inventory: branch stock balances, an append-only movement ledger, branch-to-branch transfers, cycle-count sessions with submit/review, adjustment requests with approval, and a privileged-action audit trail.

### Scope reality check

Against the platform brief, the following are **entirely absent** from code: orders, order lines, POS checkout, carts, taxes, discounts, price resolution, customers, suppliers, payments, refunds, payment reconciliation, restaurant menus and dining tables, kitchen tickets, order preparation, retail receiving, cash sessions, printers, notifications, reporting, analytics, subscriptions, and the entire offline/sync engine.

### Current limitations

- The dashboard renders four KPI cards whose values are the literal string `—` and whose hints read "will appear after the sales module is implemented" (`apps/web/src/app/App.tsx:209-247`). They are placeholders, not metrics.
- Seven of ten navigation items are permanently disabled (`App.tsx:101`).
- The worker runs but does nothing.
- Price and modifier data can be written to the database but has no application surface.

---

## B. REPOSITORY STRUCTURE

```
pos-saas-platform/
├── apps/
│   ├── api/        NestJS 12 modular monolith — HTTP boundary
│   ├── web/        React 19 + Vite 7 SPA
│   └── worker/     Node worker — foundation only (5 lines)
├── packages/
│   ├── contracts/      Shared domain types (30 lines)
│   └── shared-types/   Re-export of contracts (7 lines)
├── supabase/
│   ├── migrations/     13 applied migrations (the real source of truth)
│   ├── tests/          3 SQL test files — no runner, never executed
│   └── migration-templates/  3 unsynchronised copies of applied migrations
├── docs/           10 engineering docs + 7 ADRs
├── infrastructure/  EMPTY DIRECTORY
└── docker-compose.yml
```

### `apps/api` — NestJS modular monolith

- **Responsibility:** HTTP boundary, JWT verification, DTO validation, and _proxying_ to Supabase with the caller's own token.
- **Modules:** `auth`, `tenants`, `catalog`, `inventory`, `modules/health`, plus `@nestjs/observe`.
- **Critical design:** `SupabaseUserClientFactory` (`apps/api/src/tenants/supabase-user-client.factory.ts:10-25`) builds a client using the **publishable** key and forwards `Authorization: Bearer <user access token>`. The API therefore **never holds a service-role key** and **never bypasses RLS**. This is an excellent architectural decision and the reason tenant isolation holds.
- **Execution flow:** `JwtAuthGuard` (global `APP_GUARD`) verifies the Supabase JWT via JWKS (`supabase-jwt-verifier.service.ts`) or, for loopback local Supabase only, HS256 → guards → controller → DTO validation (`ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues`) → service → Supabase client → PostgreSQL RLS → response.
- **Known gaps:** no `ThrottlerModule` despite the dependency; no `Logger` usage anywhere; `REDIS_URL` is **required** by the env schema (`config/validation.schema.ts:12`) but never used.

### `apps/web` — React 19 + Vite 7

- **Responsibility:** tenant staff workspace.
- **Structure:** `app/` (shell), `features/` (auth, tenants, catalog, inventory), `lib/` (supabase client, locale, idempotency key).
- **Data flow:** `@tanstack/react-query` (5.90.12) for server state; `staleTime: 30s`, `retry: 1`, `refetchOnWindowFocus: false` (`main.tsx:11-19`). Supabase **Auth** runs in the browser; all _business_ data flows through the NestJS API.
- **Locale:** Arabic-first with RTL; `lib/locale.tsx` is a 492-line bilingual dictionary. UI copy is Arabic; internal identifiers stay English.

### `apps/worker` — foundation only

`main.ts` → `startup.ts` → prints `"pos-worker: foundation ready; no queues registered yet"`. No Redis, no queue, no processor. `bullmq`/`ioredis` are unused dependencies.

### `packages/contracts` + `packages/shared-types`

`BusinessVertical`, `PaymentStatus`, `SyncOperationStatus`, `TenantContext`, `SyncOperation`. **`PaymentStatus` and `SyncOperation` are declared types for systems that do not exist yet** — they are forward contracts for Phase 6/7.

### `supabase/migrations` — 13 applied migrations

Chronological, timestamped, and the authoritative schema. Note: `supabase/migration-templates/` holds three near-copies of applied migrations that have drifted and are a maintenance hazard (§G).

### CI — `.github/workflows/ci.yml`

Triggers on `main`, `phase-2/**`, `phase-3/**`, `phase-4/**`. Runs: `pnpm install --frozen-lockfile` → `pnpm -r typecheck` → `pnpm -r test` → `pnpm -r build` → `pnpm audit`. **Does not run `lint`, `format:check`, or any database test.** Branch filter will not trigger on branches named `phase-5/**` … `phase-9/**`.

---

## C. ARCHITECTURE

### System context

```
Browser (React SPA)
  │  Supabase Auth (sessions, refresh)          ┌── Supabase Cloud
  │  Bearer JWT                                 │   GoTrue / JWKS
  ▼                                              │
NestJS API (apps/api)                            │   PostgREST (public schema)
  │  verifies JWT locally                        │   RLS policies
  │  forwards SAME user token ──────────────────►│   SECURITY DEFINER RPCs
  │                                              │   private.* helper functions
  ▼                                              │
PostgreSQL ── triggers ── advisory locks          │
                                              └── (private schema, not exposed)
```

### Authentication

Supabase Auth issues ES256/RS256 JWTs; the API verifies them against the remote JWKS (`createRemoteJWKSet`, 5s timeout, 10min cache max age). HS256 is permitted **only** when `APP_ENV ∈ {local,test}` **and** `NODE_ENV ≠ production` **and** the Supabase host is loopback — a deliberate, correctly-scoped exception (`supabase-jwt-verifier.service.ts:20-31`). Tokens with `role ≠ 'authenticated'` or `is_anonymous === true` are rejected. Anonymous access is refused.

### Authorization — three layers

1. **Guard (API):** global `JwtAuthGuard` requires a valid Bearer token except on `@Public()` routes (health only).
2. **RLS (database):** the real enforcement boundary.
3. **Helper functions (database, `SECURITY DEFINER`, `set search_path = ''`):**
   - `has_active_tenant_membership(tenant)` → active membership in a `trialing`/`active` tenant.
   - `can_manage_tenant(tenant)` → owner/admin.
   - `can_manage_catalog(tenant)` → owner/admin/manager.
   - `can_manage_catalog_branch(tenant, branch)`, `can_manage_inventory_branch`, `can_approve_inventory_branch`.
   - `can_access_branch(tenant, branch)` → branch-membership OR tenant-level management.
   - `tenant_supports_vertical(tenant, vertical)` → vertical gate.
   - `is_platform_super_admin()` → membership in `private.platform_super_admins` (private schema, `REVOKE ALL` from `public, anon, authenticated`).

### Tenant and branch isolation — **STRONG**

Isolation derives from `auth.uid()` inside `SECURITY DEFINER` helpers; the `tenant_id` column on every row is immutable (dedicated `*_tenant_immutable` triggers on all 10 catalog tables and the tenant tables). Write policies uniformly carry `with check`. The `SECURITY DEFINER` RPCs — the only privileged write path — re-validate the caller against the supplied `p_tenant_id` before mutating (e.g. `4b` migration lines 454-458). **I found no cross-tenant read or write path.**

### Data integrity — **STRONG**

- Movements are append-only: `inventory_stock_movements_immutable` trigger rejects UPDATE and DELETE.
- Balances are append-only in substance: `guard_inventory_balance_update` blocks any change to quantity/scope unless the transaction-local flag `app.inventory_ledger_write` is set (only the ledger trigger sets it).
- Negative stock is impossible: the balance UPDATE carries `and current_balance.quantity_on_hand + new.quantity_delta >= 0`; no row updated ⇒ `raise exception 'Insufficient stock' using errcode = '23514'`.
- Concurrency: `pg_advisory_xact_lock` keyed on `(tenant, branch, product, variant)`, acquired in sorted order across the two branches of a transfer to prevent deadlock.
- Quantities are `numeric(18,3)` end to end, validated to ≤3 decimal places.
- Idempotency: `idempotency_key` with payload-equality comparison — a replay with a _different_ payload raises `23505`; an identical replay returns the original row with `replayed: true`.

### Background processing — **NOT IMPLEMENTED**

No queue, no producer, no consumer, no retry policy, no dead-letter handling. The `REDIS_URL` requirement in the env schema is vestigial.

### Offline architecture — **NOT IMPLEMENTED**

No IndexedDB, no Dexie usage, no outbox, no sync engine, no conflict detection, no retry/backoff, no network-state handling, no sync-status UI. The UI is honest about this: the sidebar shows `"وضع التطوير · المزامنة غير مفعّلة حاليًا"` (`App.tsx:129-131`).

### Deployment — **NOT DEFINED**

`infrastructure/` is empty. `docker-compose.yml` exists at root but is not referenced by any script other than `infra:up`/`infra:down`. No Dockerfile, no deployment manifests, no IaC, no environment promotion path, no backup/restore procedure.

---

## D. FEATURE INVENTORY

Status legend: **Complete** = end-to-end workflow with validation and tests · **Partial** = some layers missing · **UI-only** / **DB-only** · **Missing** · **Defective**.

| #   | Feature                                                   | Frontend   | Backend    | Database              | Tests | Actual Status                                                                                        |
| --- | --------------------------------------------------------- | ---------- | ---------- | --------------------- | ----- | ---------------------------------------------------------------------------------------------------- |
| 1   | Sign in / sign up                                         | ✅         | ✅         | ✅ (auth schema)      | ✅    | **Complete**                                                                                         |
| 2   | Session restore / sign out                                | ✅         | ✅         | —                     | ✅    | **Complete**                                                                                         |
| 3   | Tenant onboarding (create tenant + owner + first branch)  | ✅         | ✅         | ✅ RPC                | ✅    | **Complete**                                                                                         |
| 4   | Tenant membership listing                                 | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 5   | Branch assignment & active-branch visibility              | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 6   | Platform super-admin                                      | ❌         | ❌         | ✅                    | ❌    | **DB-only**                                                                                          |
| 7   | Roles & permissions matrix                                | ⚠️ partial | ⚠️ partial | ✅                    | ❌    | **Partial** — role checks in SQL only; no user-management UI, no invitations, no role assignment API |
| 8   | User profile (username/phone)                             | ✅         | ❌         | ✅                    | ❌    | **Partial** — signup profile trigger; no profile read/update API                                     |
| 9   | Catalog categories (CRUD)                                 | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 10  | Catalog products (CRUD + categories)                      | ✅         | ✅         | ✅ RPC                | ✅    | **Complete**                                                                                         |
| 11  | Product variants (create)                                 | ⚠️         | ✅         | ✅                    | ✅    | **Partial** — no list/update/delete UI or endpoints                                                  |
| 12  | **Pricing / price lists**                                 | ❌         | ❌         | ✅ `catalog_prices`   | ❌    | **DB-only** — table, indexes, RLS; no API, no UI                                                     |
| 13  | **Modifier groups & options**                             | ❌         | ❌         | ✅ 2 tables           | ❌    | **DB-only**                                                                                          |
| 14  | **Branch availability**                                   | ❌         | ❌         | ✅                    | ❌    | **DB-only**                                                                                          |
| 15  | Customers                                                 | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 16  | Suppliers / purchasing                                    | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 17  | Tax configuration                                         | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 18  | Discounts / promotions                                    | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 19  | Inventory balances by branch                              | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 20  | Stock movement ledger                                     | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 21  | Reorder levels / low-stock                                | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 22  | Branch-to-branch transfers                                | ✅         | ✅         | ✅ RPC                | ✅    | **Complete**                                                                                         |
| 23  | Cycle-count sessions (snapshot → count → submit → review) | ✅         | ✅         | ✅ RPC                | ✅    | **Complete**                                                                                         |
| 24  | Adjustment requests + approval                            | ✅         | ✅         | ✅ RPC                | ✅    | **Complete**                                                                                         |
| 25  | Inventory audit trail                                     | ✅         | ✅         | ✅                    | ✅    | **Complete**                                                                                         |
| 26  | CSV movement export                                       | ✅         | ⚠️         | —                     | ❌    | **Defective** — truncates at 100 rows (§F-3)                                                         |
| 27  | **Orders / order lines**                                  | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 28  | **POS checkout / cart**                                   | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 29  | **Payments / split tender / refunds**                     | ❌         | ❌         | ❌                    | ❌    | **Missing** (`PaymentStatus` type exists only)                                                       |
| 30  | **Restaurant menus**                                      | ❌         | ❌         | ⚠️ catalog tables     | ❌    | **Missing** at app layer                                                                             |
| 31  | **Dining tables / areas**                                 | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 32  | **Kitchen tickets / order prep**                          | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 33  | **Dine-in / takeaway / delivery**                         | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 34  | **Retail barcode scanning**                               | ⚠️         | ⚠️         | ✅ columns            | ❌    | **Partial** — barcode column + unique index; no scanner UI, no lookup endpoint                       |
| 35  | **Cash sessions / shifts**                                | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 36  | **Offline engine / sync**                                 | ❌         | ❌         | ❌                    | ❌    | **Missing** (dexie declared, unused)                                                                 |
| 37  | **Background jobs / printing**                            | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 38  | **Notifications**                                         | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 39  | **Reporting / analytics**                                 | ❌         | ❌         | ❌                    | ❌    | **Missing**                                                                                          |
| 40  | **Subscriptions / plans**                                 | ❌         | ❌         | ⚠️ tenant status enum | ❌    | **Partial** — `trialing`/`active` status only                                                        |
| 41  | Health endpoint                                           | ✅         | ✅         | —                     | ✅    | **Complete**                                                                                         |
| 42  | Swagger/OpenAPI (non-production)                          | ✅         | ✅         | —                     | —     | **Complete**                                                                                         |
| 43  | CI pipeline                                               | ✅         | ✅         | —                     | ✅    | **Partial** — no lint, no format, no DB tests                                                        |

**Totals:** 21 Complete · 9 Partial · 4 DB-only · 1 Defective · 8 Missing (of 43 tracked features; the product-critical sales/payments/restaurant/offline surface is entirely in the Missing band).

---

## E. DEVELOPMENT PROGRESS AND COMPLETED WORK

### Confirmed implemented (source + migrations + tests agree)

- Monorepo, workspace, turbo pipeline, pinned toolchain (Node 26.14.0 / pnpm 12.25.1).
- Supabase Auth sign-in/up/out with session restore and a signup-profile trigger.
- Tenant provisioning atomically creating tenant + owner membership + first branch + branch assignment.
- RLS-based tenant/branch/vertical isolation with helper-function authorization.
- Catalog categories, products (with category assignment via RPC), variants.
- Full inventory ledger: balances, movements, transfers, count sessions, adjustment approvals, audit events.
- Idempotency, non-negative stock, immutability, auditability — all enforced in the database.

### Implemented but **not validated**

- Everything requiring a live database. The three `supabase/tests/*.test.sql` files exist but **have never been executed**; no runner script exists; CI does not invoke them.
- The web app has never been exercised against a running API in an automated test; `apps/web` tests mock `fetch`/`supabase` entirely.

### Partially implemented

- Roles/permissions: enforced in SQL, absent as an application capability (no invitation, no role assignment, no user list).
- Product variants: schema + create endpoint, no full management.
- Barcode: data model only.

### Defective

- CSV export truncation; stock-list pagination/filter semantics; movement cursor not scope-bound; unbounded count-session payload embedding.

### Blocked by infrastructure

- Everything requiring a live PostgreSQL instance or a real Supabase session. The connected project (`wfgytxqaddbgfulqyacd`, region `eu-west-3`) exists and is configured in `.env.example`, but the docs record that the Phase-4 migration was never applied and that Auth leaked-password protection is disabled.
- Any E2E/browser-driven verification: no E2E harness exists.

### Git history signal

19 commits on `main`, all descriptive and phase-scoped. The trajectory is coherent: scaffold → auth/tenant onboarding → catalog → inventory ledger → inventory operations → bilingual UI → pagination → UI refinements. **No commit has ever been a revert, a hotfix, or a rollback**, which indicates a disciplined, additive history. The working tree contains uncommitted CSS refinement work that has not been formatted.

### Documented claims vs. code

| Claim                                                           | Source                                    | Verdict                                                          |
| --------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------- |
| "worker bootstrap only; no queue processors are registered"     | `docs/README.md:9`                        | **Accurate**                                                     |
| "lint is not configured" for web/worker                         | `docs/README.md:48`                       | **Accurate but incomplete** — the API lint script is also broken |
| "categories, products, variants and prices" as functional areas | `docs/README.md:18`                       | **Inaccurate** — no price API or UI exists                       |
| "migration has not been applied to Supabase"                    | `docs/PHASE-4-VERIFICATION-RESULTS.md:27` | **Accurate and important**                                       |
| "Its migration ledger matches the 13 migration files"           | `docs/README.md:52`                       | **Matches the repo** (13 files)                                  |

---

## F. BUILD AND EXECUTION LIFECYCLE

### Toolchain

Node `26.14.0` (`.nvmrc`), pnpm `12.25.1` (`packageManager`), turbo `2.11.13`, TypeScript `5.9.3` (web/worker) and `^6.0.3` (api — a version skew worth normalising).

### Commands (as actually defined)

```bash
corepack enable && corepack prepare pnpm@12.25.1 --activate
pnpm install --frozen-lockfile

pnpm dev          # turbo dev --parallel
pnpm build        # turbo build
pnpm typecheck    # turbo typecheck
pnpm test         # turbo test
pnpm lint         # turbo lint          # ← FAILS (see below)
pnpm format:check # prettier --check .   # ← FAILS (5 files)
pnpm audit

pnpm infra:up     # docker compose up -d
pnpm supabase:start / supabase:stop / supabase:reset
```

### Required environment (from `apps/api/src/config/validation.schema.ts`)

`APP_ENV`, `PORT`, `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_SECRET` (local-only, ≥32 chars), `REDIS_URL` (**required but unused** — a start-up blocker for a service that never talks to Redis).

### Measured baseline — 2026-12-06

| Check         | Command                          | Result                                                                                                                          |
| ------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Install       | `pnpm install --frozen-lockfile` | **PASS** — lockfile up to date, 257 ms                                                                                          |
| Typecheck     | `pnpm -r typecheck`              | **PASS** — api, web, worker all clean                                                                                           |
| Tests         | `pnpm -r test`                   | **PASS** — 14 files, **77 tests**: api 43, web 33, worker 1                                                                     |
| Build         | `pnpm -r build`                  | **PASS** — api, worker clean; web 1815 modules, `index.js` **581.42 kB (164.54 kB gzip)**, `index.css` 92.82 kB (16.75 kB gzip) |
| Lint          | `pnpm -r lint`                   | **FAIL** — `apps/api`: `'eslint' is not recognized` (not a dependency). web/worker: placeholder echoes                          |
| Format        | `pnpm format:check`              | **FAIL** — 5 files: `styles.css`, `auth.css`, `catalog.css`, `inventory.css`, `tenant-workspace.css`                            |
| Audit         | `pnpm audit`                     | **PASS** — "No known vulnerabilities found"                                                                                     |
| DB tests      | —                                | **NOT RUNNABLE** — no runner script; `supabase/tests/*.sql` never executed                                                      |
| E2E           | —                                | **ABSENT** — no harness                                                                                                         |
| Bundle budget | vite build                       | **WARN** — single chunk >500 kB, no code splitting                                                                              |

### Operational requirements (actual)

The API needs a reachable Supabase project and correct JWKS URL. The worker needs nothing (it exits after printing). The web app needs `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. There is **no** requirement for Redis, despite the env schema demanding it.

---

## G. TECHNICAL DEBT

Ranked by impact. Every entry cites location and consequence.

### Critical

| ID  | Location                                              | Debt                                                         | Impact                                                                                                                                         |
| --- | ----------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| C-1 | `apps/api/package.json:8`                             | `eslint` script without the `eslint` dependency              | `pnpm -r lint` fails; CI never runs lint, so no static analysis has ever gated a change                                                        |
| C-2 | `apps/api/src/app.module.ts`                          | `@nestjs/throttler` imported by no file                      | **No rate limiting** on auth, catalog, inventory or any endpoint — brute-force and enumeration exposure on a multi-tenant API                  |
| C-3 | `apps/api/src/inventory/inventory.service.ts:665-695` | `exportMovements` exports one page of 100                    | Silent data loss in a compliance/export path                                                                                                   |
| C-4 | `apps/api/src/inventory/inventory.service.ts:253`     | `lowStockOnly` applied after pagination                      | Broken pagination; users see empty pages with "more" indicators                                                                                |
| C-5 | `apps/api/src/inventory/inventory.service.ts:213-251` | Product-level pagination, variant-level rows                 | `pageSize` ≠ returned rows; page sizes blow up for variant-heavy catalogs                                                                      |
| C-6 | `apps/api/src/inventory/inventory.service.ts:560-570` | `inventory_count_lines` embedded for every session in a page | Unbounded payload; one session with thousands of lines is returned in full                                                                     |
| C-7 | `apps/api/src/inventory/inventory.service.ts:281-297` | Movement cursor not bound to tenant/branch/vertical scope    | A cursor can be replayed against a different scope; the catalog cursor _is_ scope-bound (`catalog.service.ts:22-56`) — inconsistent and unsafe |
| C-8 | whole repository                                      | No executable database test                                  | Every RLS claim is static-review-only; one typo in a policy ships undetected                                                                   |

### High

| ID   | Location                                                           | Debt                                                                                              | Impact                                                                                                                                                                      |
| ---- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H-1  | `apps/web/src/app/App.tsx:43`                                      | `useState` navigation; no routes                                                                  | No deep links, state lost on refresh, no per-route guards                                                                                                                   |
| H-2  | `apps/web/src/features/auth/inventory-page.tsx` (712 lines)        | Orphaned duplicate, bundled                                                                       | Dead code in production bundle; a trap for maintainers                                                                                                                      |
| H-3  | `apps/web/package.json:14-24`                                      | `dexie`, `zustand`, `react-hook-form`, `@hookform/resolvers`, `zod` unused                        | ~5 unused deps; `dexie` falsely signals an offline engine                                                                                                                   |
| H-4  | `apps/web/package.json` + `vite.config.ts`                         | Tailwind v4 installed, wired, imported, used zero times                                           | Preflight-only dependency; misleading to maintainers                                                                                                                        |
| H-5  | `apps/web/src/**.css` (5,513 lines)                                | 164 distinct hardcoded hex colours against a 30-token `:root`                                     | Token system bypassed; no theme control; unmaintainable                                                                                                                     |
| H-6  | `apps/web/src/**.css`                                              | 18 distinct breakpoint values                                                                     | No responsive scale; unpredictable layout behaviour                                                                                                                         |
| H-7  | `apps/api/src/inventory/inventory.controller.ts:114-133` + service | `setCountLine`, `submitCountSession`, `reviewCountSession`, `reviewAdjustment` take no `tenantId` | Scope relies solely on RLS; the API layer cannot express or test tenant scope                                                                                               |
| H-8  | `apps/api/src`                                                     | No `Logger` usage; only `@nestjs/observe`                                                         | No structured application logs, no request logging, no audit trail of API activity                                                                                          |
| H-9  | `supabase/migration-templates/` (3 files)                          | Unsynchronised copies of applied migrations                                                       | Drift hazard: editing a template does not change the schema, and vice versa                                                                                                 |
| H-10 | `apps/api/src/inventory/inventory.controller.ts:51-60`             | CSV export has no row cap, no `hasMore`, no streaming                                             | A large export is a synchronous memory spike and a truncated answer                                                                                                         |
| H-11 | `supabase/migrations/20261205163000_*`, `20261205163503_*`         | Function bodies patched by string replacement on `pg_get_functiondef`                             | Brittle: any reformat of the target function aborts the migration or, worse, patches the wrong text. It does fail loudly, which is acceptable, but it is a maintenance trap |
| H-12 | `.github/workflows/ci.yml:5`                                       | Branch filter lists only `phase-2/3/4/**`                                                         | Later phase branches will not trigger CI                                                                                                                                    |

### Medium

| ID   | Location                                                                                                   | Debt                                                      | Impact                                                                     |
| ---- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------- |
| M-1  | `apps/web/src/features/inventory/inventory-operations.tsx` (1491)                                          | Single 1,491-line component                               | Unmaintainable; high change-risk; no isolated tests                        |
| M-2  | same + `inventory-page.tsx` (1075) + `catalog-page.tsx` (1028)                                             | Components > 1,000 lines                                  | Same                                                                       |
| M-3  | `apps/api/src`                                                                                             | No `Logger`, no request-scoped logging, no correlation id | Poor incident diagnosis                                                    |
| M-4  | `apps/api/src/config/validation.schema.ts:12`                                                              | `REDIS_URL` required but unused                           | Blocks local start-up for no benefit                                       |
| M-5  | `apps/api/src/app.module.ts`                                                                               | `@nestjs/swagger` present but no `@ApiProperty` on DTOs   | OpenAPI schema is untyped and unusable as a contract                       |
| M-6  | `apps/web/src/app/App.tsx:209-247`                                                                         | Dashboard renders `—` placeholder KPIs                    | Decorative metrics — explicitly called out as an anti-pattern in the brief |
| M-7  | `apps/web/src/app/App.tsx:129-131`                                                                         | Offline chip is hardcoded text                            | It will silently lie once sync ships; should be driven by real state       |
| M-8  | `apps/web/src/features/auth/registration-validation.ts` vs `apps/api/src/tenants/dto/create-tenant.dto.ts` | Frontend validation not mirrored in DTOs                  | Divergent rules between client and server                                  |
| M-9  | `apps/api` TS `^6.0.3` vs workspace `5.9.3`                                                                | Two TypeScript majors in one monorepo                     | Inconsistent type semantics across packages                                |
| M-10 | `apps/web`                                                                                                 | No route-level error boundary                             | A render throw blanks the whole shell                                      |
| M-11 | `infrastructure/`                                                                                          | Empty directory                                           | No deployment or local-infra definition                                    |
| M-12 | `packages/contracts` (30 lines)                                                                            | Effectively unused by apps                                | Shared-contract layer is not actually shared                               |

### Low

`prefers-reduced-motion` is honoured in 4 of 6 CSS files (`navigation.css`, `dashboard-auth.css`, `tenant-workspace.css` lack it). No `<img>` elements exist, so `alt` handling is untested in practice. `apps/web/tsconfig.tsbuildinfo` is committed. `pnpm.overrides` in root `package.json` is ignored by pnpm 12 (warning observed during install) — the `minimatch` override must move to `pnpm-workspace.yaml`.

---

## H. SECURITY ASSESSMENT

| Area                              | Verdict       | Detail                                                                                                                                              |
| --------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| JWT verification                  | **Strong**    | Asymmetric JWKS by default; HS256 locked to loopback+non-prod; issuer/audience/alg pinned; anonymous rejected                                       |
| Secret handling                   | **Strong**    | `.env` gitignored; no secret tracked; only the publishable key is exposed to the browser; `private` schema revoked from `public/anon/authenticated` |
| Tenant isolation (RLS)            | **Strong**    | `with check` on all writes; immutable `tenant_id`; scope re-validated inside `SECURITY DEFINER` RPCs                                                |
| Branch isolation                  | **Strong**    | `can_access_branch` used consistently; transfers require management rights on _both_ branches                                                       |
| Vertical isolation                | **Strong**    | `tenant_supports_vertical` gates every policy and RPC                                                                                               |
| Privilege escalation              | **Strong**    | Self-approval blocked for ordinary users; override limited to platform super-admins and always written to the audit trail                           |
| Auditability                      | **Partial**   | Inventory has a solid audit table; **catalog mutations, tenant changes and role changes are not audited**                                           |
| Rate limiting                     | **Missing**   | `@nestjs/throttler` unused — no throttling on any endpoint                                                                                          |
| Transport/headers                 | **Partial**   | `helmet()` applied; CORS allow-list from env; no CSP configured                                                                                     |
| API logging                       | **Missing**   | No request logging, no auth-failure logging, no audit of administrative actions                                                                     |
| Data-at-rest (card data)          | **N/A today** | No payment system exists — must not be built to store PAN/CVV                                                                                       |
| E2E adversarial isolation testing | **Missing**   | No test proves cross-tenant denial at runtime                                                                                                       |

**Note on the `private` schema:** `docs/README.md:54` records that the Supabase advisor reported `private.platform_super_admins` with RLS disabled. This is correct and intentional — it is a private schema table reachable only through `SECURITY DEFINER` helpers, with all direct grants revoked. It should **not** have RLS enabled blindly; the correct control is schema-level revocation, which is already in place. The doc's guidance is right.

---

## I. DATA ARCHITECTURE & SCALE

### Expected volume by table

| Table                           | Growth                               | Strategy in place                                                          | Adequate?                                          |
| ------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------- |
| `inventory_stock_movements`     | Highest — one row per movement, ever | Append-only; index `(tenant_id, branch_id, created_at)`; cursor pagination | **Yes**                                            |
| `inventory_stock_balances`      | One row per product/variant/branch   | Unique scope constraint; upsert                                            | **Yes**                                            |
| `catalog_products`              | Thousands → millions                 | Trigram name index; cursor pagination on `(created_at, id)`                | **Yes**                                            |
| `catalog_product_variants`      | High                                 | Product FK index                                                           | **Yes**                                            |
| `inventory_count_lines`         | High per session                     | Session FK index                                                           | **Yes**, but the API embeds them unboundedly (C-6) |
| `inventory_audit_events`        | High                                 | Branch/actor/entity indexes                                                | **Yes**                                            |
| `inventory_adjustment_requests` | Medium                               | Status + branch indexes                                                    | **Yes**                                            |

### Frontend data handling

- Catalog and inventory use `useInfiniteQuery` with cursor pagination — appropriate for long lists.
- `useInfiniteQuery` on products + `useQuery` on balances: correct.
- **No virtualization** — acceptable while pages are bounded at 50, but required once a single logical page can contain hundreds of variant-expanded rows (C-5).
- **No code splitting** — a single 581 kB chunk. Route-level lazy loading is the natural fix once routes exist (H-1).
- No unbounded list rendering identified; every list path is server-paged.

### Performance measurement status

**No performance measurement has been performed.** No load test, no `EXPLAIN ANALYZE`, no bundle budget in CI, no Lighthouse run, no API latency baseline. The numbers in this report are build output only. Any performance claim beyond "builds in 7.75 s" would be fabricated.

---

## J. ARCHITECTURAL DECISIONS — VERIFIED vs. THE RECORDED DIRECTION

| Recorded decision                             | Actual                                              | Verdict                    |
| --------------------------------------------- | --------------------------------------------------- | -------------------------- |
| React + Vite + TypeScript                     | ✅ React 19.2.3, Vite 7.3.7, TS 5.9.3               | **Confirmed**              |
| NestJS modular monolith                       | ✅ NestJS 12, 5 modules                             | **Confirmed**              |
| Supabase PostgreSQL                           | ✅ Cloud project `wfgytxqaddbgfulqyacd` (eu-west-3) | **Confirmed**              |
| Supabase Auth                                 | ✅ GoTrue + JWKS                                    | **Confirmed**              |
| Typed Supabase clients + RPC + SQL migrations | ✅ Publishable-key client, user token forwarded     | **Confirmed and improved** |
| Redis + BullMQ                                | ❌ Declared only; no Redis connection, no queue     | **Not implemented**        |
| Transactional outbox                          | ❌ No outbox table, no publisher                    | **Not implemented**        |
| Monorepo                                      | ✅ pnpm workspaces + turbo                          | **Confirmed**              |

The architecture that _was_ built is coherent and, in the database, exemplary. The gap is between the recorded direction and the delivered breadth — not between the delivered architecture and good practice.

---

## K. RECOMMENDED SEQUENCE

Derived from the findings, ordered by dependency and by risk retired per unit of effort.

**Milestone A — Make the repository honestly green** _(small, unblocks everything)_

1. Add `eslint` + config to `apps/api`; add real lint scripts to `apps/web` and `apps/worker`; wire `lint` and `format:check` into CI.
2. Format the 5 outstanding CSS files (preserving the user's uncommitted work).
3. Remove the orphaned `features/auth/inventory-page.tsx`.
4. Remove the five unused web dependencies; wire Tailwind properly **or** remove it — a decision, not a drift.
5. Enable rate limiting (`ThrottlerModule`) and add a `Logger`.
6. Add a Supabase SQL test runner and wire the three `supabase/tests/*.sql` files into CI.

**Milestone B — Correct the inventory read paths** _(data correctness)_ 7. Rewrite `listStock` to page over balances (not products) with DB-level `lowStock` filtering, scope-bound cursor, and a correct `hasMore`. 8. Scope-bind the movement cursor to `(tenantId, branchId, vertical)`, matching the catalog cursor's contract. 9. Make the CSV export paginate fully (or stream), and report the exported row count. 10. Stop embedding `inventory_count_lines` in the session list query; fetch line counts separately.

**Milestone C — Introduce routing and a real design system** _(enables every later UI milestone)_ 11. Add `react-router` routes with lazy-loaded pages, an error boundary, and URL-backed navigation. 12. Consolidate the 164 colours into a token scale; adopt a fixed breakpoint set; keep the user's in-progress refinement work.

**Milestone D — Product surface, in dependency order** 13. **Prices** — expose the existing `catalog_prices` table through API + UI (schema is already paid for). 14. **Orders + checkout** — order/order-line schema, server-side cart validation, price snapshots, atomic sale posting with inventory deduction. 15. **Payments** — payment intents/allocations, split tender, refunds, idempotency, reconciliation. 16. **Restaurant** — menus, availability, modifiers, dining tables/areas, kitchen tickets. 17. **Retail** — barcode lookup, cash sessions, receiving. 18. **Offline** — Dexie outbox, sync engine, conflict policy, sync status UI.

**Milestone E — Production hardening** 19. Rate/load tests, query-plan review, backup/restore drill, deployment definition, operational runbooks.

---

## L. WHAT THIS REPORT DOES NOT CLAIM

- It does not claim any performance number was measured. None were.
- It does not claim any migration was applied to a live database. None was, per the repository's own verification records.
- It does not claim the RLS policies are proven correct at runtime. They are correct by static reading and by the design of the helpers — but unproven by execution, because no database test has ever run.
- It does not claim the connected Supabase project currently matches these 13 migrations. The repository's own notes (`docs/README.md:52`) say the ledger matched at the time of that review; that has not been re-verified in this session, and no credentials were used to connect.

---

## M. EVIDENCE INDEX

| Area               | Primary sources                                                                                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo & tooling | `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.github/workflows/ci.yml`                                                                                               |
| API                | `apps/api/src/**` (26 files), `apps/api/package.json`, `apps/api/src/config/validation.schema.ts`                                                                                       |
| Web                | `apps/web/src/**` (24 files, ~5,513 CSS lines), `apps/web/package.json`, `apps/web/vite.config.ts`                                                                                      |
| Worker             | `apps/worker/src/**`, `apps/worker/package.json`                                                                                                                                        |
| Database           | `supabase/migrations/*` (13 files, ~207 KB SQL)                                                                                                                                         |
| DB tests           | `supabase/tests/*.test.sql` (3 files)                                                                                                                                                   |
| Existing docs      | `docs/README.md`, `docs/REMAINING-PHASES-ROADMAP.md`, `docs/UNIFIED-UI-DESIGN-SYSTEM.md`, `docs/PHASE-2-SECURITY-VERIFICATION.md`, `docs/PHASE-4-VERIFICATION-RESULTS.md`, `docs/adr/*` |
| History            | `git log --oneline` (19 commits), `git status`, `git diff --stat`                                                                                                                       |
| Baseline           | Executed `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, `pnpm -r test`, `pnpm -r build`, `pnpm -r lint`, `pnpm format:check`, `pnpm audit` on 2026-12-06                        |
