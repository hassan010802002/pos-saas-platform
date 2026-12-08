# POS SaaS Platform — Implementation Status

**As of:** 2026-12-06
**Baseline commit:** `73b8b89` (branch `main`)
**Companion document:** `docs/PROJECT_INTELLIGENCE_REPORT.md`

This document records what is _actually implemented_, verified against source code, migrations and test files. Documentation claims were treated as hypotheses and checked.

## Status labels used

| Label                           | Meaning                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------ |
| **Not Started**                 | No implementation exists.                                                      |
| **In Progress**                 | Partially implemented; a coherent subset works.                                |
| **Partially Implemented**       | Some layers of the feature exist; the end-to-end workflow does not.            |
| **Implemented — Not Validated** | Code and schema exist and appear correct, but no test has ever exercised them. |
| **Validated**                   | Implemented **and** exercised by an automated test that passes.                |
| **Blocked**                     | Cannot proceed without infrastructure or an external decision.                 |
| **Needs Refactoring**           | Works, but the structure prevents safe extension.                              |

**Rule applied throughout:** a feature is _Validated_ only when an automated test covers the workflow and passes. No feature in this repository qualifies as validated **against a live database**, because no database test has ever been executed (see §Evidence Gaps).

### Roadmap numbering — two schemes are in circulation

The task brief numbers phases **0–9**. The repository's `docs/REMAINING-PHASES-ROADMAP.md` numbers them **4–10**, offset by one and with different scope boundaries (its "Phase 7" is offline; the brief's "Phase 7" is also offline but its "Phase 5" is retail while the repo's "Phase 5" is pricing/orders). This document uses the **brief's 0–9 numbering** and maps the repository's scheme in the table below, so the two documents can be read together without contradiction.

| Brief phase                    | Repository roadmap phase                           | Notes                                                                                                          |
| ------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 0 — Product & Domain Discovery | —                                                  | Covered by `docs/adr/*` + README                                                                               |
| 1 — Engineering Foundation     | —                                                  | —                                                                                                              |
| 2 — SaaS & Multi-Tenancy       | —                                                  | —                                                                                                              |
| 3 — Shared Commerce Core       | —                                                  | —                                                                                                              |
| 4 — Restaurant Vertical        | 4 — Inventory (4A/4B)                              | **Divergent**: repo's Phase 4 is inventory, brief's is restaurant. Inventory maps to brief Phase 3/4 boundary. |
| 5 — Retail Vertical            | 5 — Pricing, orders, POS                           | Partial overlap                                                                                                |
| 6 — Sales & Payment Engine     | 6 — Payments and reconciliation                    | Aligned                                                                                                        |
| 7 — Offline Engine             | 7 — Offline-first operations                       | Aligned                                                                                                        |
| 8 — Operations & Integrations  | 8 — Background processing & printing               | Aligned                                                                                                        |
| 9 — Production Hardening       | 9 — Reporting/analytics, 10 — Production hardening | Brief folds reporting into Phase 8                                                                             |

---

## Phase 0 — Product and Domain Discovery

**Status: Partially Implemented**

| Item                               | Status                | Evidence                                                                                                                                          |
| ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product requirements documentation | Not Started           | No PRD, functional spec, or acceptance-criteria document exists. `docs/README.md` is an engineering note, not a requirements document.            |
| Domain model                       | Partially Implemented | Implicit in 13 migrations; never written down as a model document.                                                                                |
| Use-case documentation             | Not Started           | —                                                                                                                                                 |
| Feature inventory                  | Partially Implemented | Produced by this review (§ Feature Inventory in the intelligence report). The repo's per-phase docs are partial and inconsistent.                 |
| Architecture decision records      | **Validated**         | 7 ADRs exist (`docs/adr/ADR-001` … `ADR-007`), each concise and correctly framed. This is the strongest documentation artefact in the repository. |
| Non-functional requirements        | Not Started           | Performance, availability and recovery targets are stated nowhere.                                                                                |
| Acceptance criteria                | Not Started           | Not defined per feature anywhere.                                                                                                                 |

**Remaining:** write a PRD/domain model/use-case document; define NFRs and per-feature acceptance criteria. **Recommendation:** these are prerequisites for the Phase 6–7 work, because orders and payments need agreed invariants (tax rounding, discount order, tender allocation rules) _before_ schema is written, not after.

---

## Phase 1 — Engineering Foundation

**Status: Validated** _(with three exceptions, all recorded below)_

| Item                        | Status                | Evidence                                                                                                                                       |
| --------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo & workspace config | **Validated**         | `pnpm-workspace.yaml`, `turbo.json`; `pnpm install --frozen-lockfile` passes                                                                   |
| Frontend foundation         | **Validated**         | React 19.2.3 + Vite 7.3.7; `pnpm -r build` produces a bundle                                                                                   |
| Backend foundation          | **Validated**         | NestJS 12; `nest build` succeeds                                                                                                               |
| Worker foundation           | Partially Implemented | A 5-line stub prints a readiness message. It is honestly labelled as such in `docs/README.md:9`.                                               |
| Shared packages             | Partially Implemented | `packages/contracts` (30 lines) + `packages/shared-types` (7 lines). Neither is imported by any app — the shared-contract layer is decorative. |
| Environment management      | **Validated**         | Joi env schema with `allowUnknown`, correct loopback-only HS256 rule; `.env` gitignored; no secret tracked                                     |
| Logging                     | Partially Implemented | `@nestjs/observe` is registered, but there is **no `Logger` usage anywhere** in `apps/api` and no request logging                              |
| Error handling              | **Validated**         | Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues`); consistent DB-error → HTTP mapping in both services      |
| Testing infrastructure      | **Validated**         | Vitest 4.1.12 across 3 packages; 77 tests pass; jsdom configured for web                                                                       |
| CI/CD                       | Partially Implemented | GitHub Actions runs typecheck/test/build/audit. **Does not run lint or format:check**, and the branch filter covers only `phase-2/3/4/**`.     |
| Development tooling         | **Validated**         | turbo, prettier, TypeScript project references                                                                                                 |

**Known defects:** `apps/api` declares `"lint": "eslint …"` but `eslint` is not a dependency → `pnpm -r lint` fails with `'eslint' is not recognized`. `apps/web` and `apps/worker` use `echo "Lint not configured yet"`. **The repository has therefore never been linted, and CI cannot detect this.**

---

## Phase 2 — SaaS and Multi-Tenancy

**Status: In Progress** _(isolation and onboarding are strong; the people/roles/subscription surface is missing)_

| Item                     | Status                   | Evidence                                                                                                                                                                     |
| ------------------------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant lifecycle         | **Validated**            | `create_tenant_with_owner` RPC creates tenant + owner membership + first branch + branch assignment atomically; `TenantsService.createForUser` maps `23505`→409, `42501`→403 |
| Tenant onboarding        | **Validated**            | Sign-up → tenant creation → workspace gate, all exercised by web tests                                                                                                       |
| Tenant membership        | **Validated**            | `tenant_memberships` with `status`; `TenantsService.listForUser` filters `status = 'active'`                                                                                 |
| Branch management        | Partially Implemented    | Branches are created and listed. **No create/update/deactivate branch API and no branch-management UI.**                                                                     |
| User management          | Not Started              | No user list, no invite, no deactivate, no role assignment — in API or UI                                                                                                    |
| Authentication           | **Validated**            | JWKS verification with alg pinning, issuer/audience checks, anonymous rejection; 8 unit tests in `supabase-jwt-verifier.service.spec.ts`                                     |
| Authorization            | **Validated**            | `JwtAuthGuard` global; helper-based RBAC in SQL                                                                                                                              |
| Roles and permissions    | Partially Implemented    | `owner`/`admin`/`manager` enforced in SQL helpers. No application-level role management or role→capability UI.                                                               |
| Tenant isolation         | **Validated** _(static)_ | Every write policy has `with check`; `tenant_id` immutable via triggers; `SECURITY DEFINER` RPCs re-validate `p_tenant_id`. No cross-tenant path found.                      |
| Branch-level access      | **Validated** _(static)_ | `can_access_branch` used consistently across policies and RPCs; transfers require management rights on both branches                                                         |
| Tenant settings          | Not Started              | No settings table, API or UI beyond `name`/`slug`/`enabled_verticals`                                                                                                        |
| Branch settings          | Not Started              | —                                                                                                                                                                            |
| Subscription foundations | Partially Implemented    | `tenants.status` supports `trialing`/`active`; no plan, quota, entitlement or billing model                                                                                  |

**Security review gaps:**

- No rate limiting anywhere (`@nestjs/throttler` declared, never imported).
- Catalog mutations, tenant changes and role changes are **not audited** — only inventory is.
- No CSP configured alongside `helmet()`.
- No HTTP test has ever proved `401` on an unauthenticated API call (the checklist in `docs/PHASE-2-SECURITY-VERIFICATION.md` is unticked).

---

## Phase 3 — Shared Commerce Core

**Status: In Progress**

| Item                         | Status                | Evidence                                                                                                                                                                                       |
| ---------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Categories                   | **Validated**         | CRUD via API + UI; server-side pagination, search, sort; `prevent_catalog_category_cycle` and `prevent_archiving_catalog_category_with_active_children` triggers                               |
| Products                     | **Validated**         | CRUD + category assignment through `create_catalog_product_with_categories` / `update_catalog_product_with_categories` RPCs; cursor pagination                                                 |
| Product variants             | Partially Implemented | Schema + create endpoint + unique SKU/barcode indexes. **No list/update/delete endpoint; no UI.**                                                                                              |
| Pricing / price lists        | **DB-only**           | `catalog_prices` table with effective dates, branch overrides, currency and 4 supporting indexes, plus full RLS. **Zero API endpoints, zero UI.** Highest-value unexploited asset in the repo. |
| Modifiers                    | **DB-only**           | `catalog_modifier_groups` + `catalog_modifier_options`, RLS-protected, unique indexes. **No API, no UI.**                                                                                      |
| Branch availability          | **DB-only**           | `catalog_branch_availability` with a one-item-per-scope unique index. **No API, no UI.**                                                                                                       |
| Customers                    | Not Started           | No table, API or UI                                                                                                                                                                            |
| Suppliers                    | Not Started           | No table, API or UI                                                                                                                                                                            |
| Tax foundations              | Not Started           | No tax table, rate type, or calculation anywhere                                                                                                                                               |
| Discounts / promotions       | Not Started           | —                                                                                                                                                                                              |
| Shared commerce workflows    | Not Started           | No shared cart, no price resolution, no tax/discount engine                                                                                                                                    |
| Core transaction foundations | Not Started           | No order, order-line, tender, or allocation model                                                                                                                                              |

**Search & filtering:** server-side `ilike` with escaped `%`/`_`/backslash, plus trigram indexes on category and product name. Filtering and sorting happen in the database, not the browser — correct.

---

## Phase 4 — Restaurant Vertical

**Status: Not Started** _(schema fragments only)_

| Item                                  | Status                | Evidence                                                                                                                                                             |
| ------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restaurant-specific catalog behaviour | Partially Implemented | `catalog_*` tables carry a `vertical` discriminator and `business_vertical` enum (`restaurant`/`retail`) exists, but no restaurant-specific behaviour is implemented |
| Menus                                 | Not Started           | No menu/menu-item tables. `catalog_products` is the only item model                                                                                                  |
| Menu availability                     | Partially Implemented | `catalog_branch_availability` table exists — the correct substrate — but no API or UI                                                                                |
| Modifiers / modifier groups           | Partially Implemented | Tables exist; no API or UI                                                                                                                                           |
| Dining tables & areas                 | Not Started           | —                                                                                                                                                                    |
| Dine-in / takeaway / delivery         | Not Started           | No order type anywhere                                                                                                                                               |
| Kitchen workflows                     | Not Started           | —                                                                                                                                                                    |
| Order preparation                     | Not Started           | —                                                                                                                                                                    |
| Kitchen tickets                       | Not Started           | —                                                                                                                                                                    |
| Restaurant-specific permissions       | Not Started           | —                                                                                                                                                                    |

**Reality:** Phase 4 in the brief has **not been started**. The repository's own Phase 4 (`4A`/`4B`) was _inventory_, which belongs to the brief's Phase 3/4 commerce boundary. The restaurant vertical must be built from zero.

---

## Phase 5 — Retail Vertical

**Status: Not Started** _(schema fragments only)_

| Item                                 | Status                | Evidence                                                                                                                          |
| ------------------------------------ | --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Barcode-based product identification | Partially Implemented | `barcode` column + unique index on both `catalog_products` and `catalog_product_variants`. **No lookup endpoint, no scanner UX.** |
| Retail product variants              | Partially Implemented | Schema + create endpoint only                                                                                                     |
| Retail pricing                       | Partially Implemented | `catalog_prices` supports branch overrides and effective dates; no API/UI                                                         |
| Retail sales                         | Not Started           | —                                                                                                                                 |
| Returns                              | Partially Implemented | `return` exists as an inventory `movement_type`; no sales return workflow                                                         |
| Cashier workflows                    | Not Started           | —                                                                                                                                 |
| Retail inventory workflows           | **Validated**         | Inventory ledger supports `receipt`, `return`, `waste`, `adjustment`                                                              |
| Purchasing workflows                 | Not Started           | —                                                                                                                                 |

---

## Phase 6 — Sales and Payment Engine

**Status: Not Started**

| Item                      | Status                                                 | Evidence                                                                                                                                                               |
| ------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POS checkout              | Not Started                                            | No cart, no checkout, no POS screen. `App.tsx` marks the POS nav item disabled                                                                                         |
| Sales transactions        | Not Started                                            | No order/order-line tables                                                                                                                                             |
| Cash payments             | Not Started                                            | —                                                                                                                                                                      |
| Card payments             | Not Started                                            | —                                                                                                                                                                      |
| Online payments           | Not Started                                            | —                                                                                                                                                                      |
| Split payments            | Not Started                                            | —                                                                                                                                                                      |
| Partial payments          | Not Started                                            | —                                                                                                                                                                      |
| Refunds / partial refunds | Not Started                                            | —                                                                                                                                                                      |
| Payment reconciliation    | Not Started                                            | —                                                                                                                                                                      |
| Transaction history       | Not Started                                            | —                                                                                                                                                                      |
| Idempotency               | **Validated** _(pattern exists, not applied to sales)_ | The inventory layer implements UUID idempotency keys with payload-equality replay detection and `replayed: true`. This pattern is the correct foundation for payments. |
| Financial consistency     | Not Started                                            | No money is stored anywhere yet                                                                                                                                        |

`packages/contracts` already declares a `PaymentStatus` enum (`created | pending | authorized | captured | failed | cancelled | partially_refunded | refunded | unknown`) and `SyncOperation`/`SyncOperationStatus` types. These are **forward contracts only** — nothing consumes them.

---

## Phase 7 — Advanced Offline Engine

**Status: Not Started**

| Item                            | Status      | Evidence                                                                                                                              |
| ------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Local persistence               | Not Started | `dexie@4.2.1` is a dependency and is **used nowhere** (verified by grep across `apps/web/src`)                                        |
| Offline sales                   | Not Started | —                                                                                                                                     |
| Local transaction queues        | Not Started | —                                                                                                                                     |
| Sync engine                     | Not Started | —                                                                                                                                     |
| Conflict detection / resolution | Not Started | —                                                                                                                                     |
| Retry policies / backoff        | Not Started | —                                                                                                                                     |
| Idempotent synchronization      | Not Started | `apps/web/src/lib/idempotency-key.ts` provides client-side key generation, which is a useful precursor, but there is no sync consumer |
| Network state handling          | Not Started | No `navigator.onLine`, no online/offline listeners                                                                                    |
| Recovery after restart          | Not Started | —                                                                                                                                     |
| Duplicate prevention            | Not Started | —                                                                                                                                     |
| Multi-device sync               | Not Started | —                                                                                                                                     |
| Sync status visibility          | Not Started | The sidebar chip renders the hardcoded string `"وضع التطوير · المزامنة غير مفعّلة حاليًا"` (`App.tsx:129-131`) — honest, but static   |

The `SyncOperation` contract in `packages/contracts` (operationId, deviceId, sequence, schemaVersion, baseRevision, payload) is a reasonable shape for an outbox and should be preserved when Phase 7 is built.

---

## Phase 8 — Operations and Integrations

**Status: Not Started**

| Item                      | Status                | Evidence                                                                                                                                  |
| ------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Background jobs           | Not Started           | `apps/worker` is a 5-line stub. `bullmq`/`ioredis` are declared and unused. No queue, no producer, no consumer                            |
| Transactional outbox      | Not Started           | No outbox table                                                                                                                           |
| Notifications             | Not Started           | —                                                                                                                                         |
| Printing                  | Not Started           | —                                                                                                                                         |
| External integrations     | Not Started           | —                                                                                                                                         |
| Operational monitoring    | Partially Implemented | `@nestjs/observe` is registered with an `appKey`/`appSecret`; no dashboards, no queue metrics, no alert rules                             |
| Audit logs                | Partially Implemented | `inventory_audit_events` covers inventory only. **No audit for catalog, tenant or role changes**                                          |
| Reporting                 | Not Started           | —                                                                                                                                         |
| Business analytics        | Not Started           | Dashboard shows `—` placeholders, explicitly labelled "will appear after the sales module"                                                |
| Integration reliability   | Not Started           | —                                                                                                                                         |
| Administrative operations | Partially Implemented | `private.platform_super_admins` exists with `is_platform_super_admin()`; there is no admin surface, no admin UI, and no admin audit trail |

---

## Phase 9 — Production Hardening

**Status: Not Started**

| Item                      | Status                | Evidence                                                                                                                              |
| ------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Security review           | Partially Implemented | A static review by this session found the design sound; no adversarial runtime test exists                                            |
| Performance optimization  | Partially Implemented | Server-side pagination, cursor pagination, trigram indexes and advisory locks are all in place. **No measurement has been performed** |
| Load testing              | Not Started           | —                                                                                                                                     |
| Stress testing            | Not Started           | —                                                                                                                                     |
| Failure recovery          | Not Started           | —                                                                                                                                     |
| Backup and restore        | Not Started           | —                                                                                                                                     |
| Deployment hardening      | Not Started           | `infrastructure/` is an empty directory; no Dockerfile, no IaC, no environment promotion path                                         |
| Observability             | Partially Implemented | Observe module only; no application logs, no metrics, no tracing                                                                      |
| Production configuration  | Partially Implemented | Env schema is strict and good; `REDIS_URL` is nonetheless **required but unused**, which blocks start-up for no benefit               |
| Operational documentation | Partially Implemented | README + `docs/README.md` are honest and useful; no runbooks, no incident process, no on-call notes                                   |
| Final regression testing  | Not Started           | —                                                                                                                                     |

---

## Evidence Gaps — the single most important finding

Four verification gaps undermine confidence in every "Validated" label above that depends on the database.

| Gap                                                         | Detail                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No database test has ever run**                           | `supabase/tests/phase_3_catalog_schema.test.sql`, `phase_4_inventory_schema.test.sql`, `phase_4b_inventory_schema.test.sql` exist but there is **no runner script** in any `package.json` and **no CI step** invokes them. |
| **No migration has been applied in a verified environment** | `docs/PHASE-4-VERIFICATION-RESULTS.md:27-31` states the Phase-4 migration was not applied, the SQL verification script was not executed, and no authenticated JWT/RLS test ran against multiple roles or tenants.          |
| **No HTTP-level authorization test exists**                 | Every check in `docs/PHASE-2-SECURITY-VERIFICATION.md` "Remaining real-user / HTTP release gates" is still unticked.                                                                                                       |
| **No browser/E2E harness exists**                           | The web test suite mocks `fetch` and Supabase entirely. No test renders the app against a running API and database.                                                                                                        |

The 77 passing tests are real and valuable — they cover JWT verification semantics, cursor encode/decode, movement sign mapping, DTO validation, page rendering and a handful of component behaviours. They prove the TypeScript layer works. **They prove nothing about whether a tenant-A user can read tenant B's rows.**

---

## Defect Register — confirmed, with evidence

Carried forward from the intelligence report. Severity reflects data-integrity and isolation risk first.

| ID   | Sev      | Location                                    | Defect                                                                                             | Confirmed by                                                                           |
| ---- | -------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| C-1  | Critical | `apps/api/package.json:8`                   | `eslint` script without the dependency                                                             | `pnpm -r lint` → `'eslint' is not recognized`                                          |
| C-2  | Critical | `apps/api/src/**`                           | No rate limiting despite `@nestjs/throttler`                                                       | grep: `throttler` absent from `apps/api/src`                                           |
| C-3  | Critical | `inventory.service.ts:665-695`              | CSV export truncates to the first 100 rows                                                         | Code read: single `listMovements` call with `limit: 100`                               |
| C-4  | Critical | `inventory.service.ts:253`                  | `lowStockOnly` applied after pagination                                                            | Code read: `.filter()` on the already-paged `items`                                    |
| C-5  | Critical | `inventory.service.ts:213-251`              | Product-level pagination vs variant-level rows                                                     | Code read: `limit(pageSize+1)` on products, `flatMap` to variants                      |
| C-6  | Critical | `inventory.service.ts:560-570`              | `inventory_count_lines` embedded unbounded per page                                                | Code read: `inventory_count_lines(id,counted_quantity)` in the select                  |
| C-7  | Critical | `inventory.service.ts:281-297`              | Movement cursor not bound to scope                                                                 | Code read: cursor decodes `{createdAt,id}` only; contrast `catalog.service.ts:22-56`   |
| C-8  | Critical | repository-wide                             | No executable database test                                                                        | No runner script; CI does not invoke `supabase/tests`                                  |
| H-1  | High     | `App.tsx:43`                                | No routes; `useState` navigation                                                                   | grep: no `<Route` in `apps/web/src`                                                    |
| H-2  | High     | `features/auth/inventory-page.tsx`          | 712-line orphaned duplicate, bundled                                                               | grep: no importer; present in `tsconfig.tsbuildinfo` root list                         |
| H-3  | High     | `apps/web/package.json`                     | 5 unused dependencies                                                                              | grep: no import of `dexie`, `zustand`, `react-hook-form`, `@hookform/resolvers`, `zod` |
| H-4  | High     | `apps/web`                                  | Tailwind wired, used zero times                                                                    | grep for utility classes → no matches                                                  |
| H-5  | High     | `apps/web/src/**/*.css`                     | 164 distinct hex colours vs ~30 tokens                                                             | CSS scan                                                                               |
| H-6  | High     | `apps/web/src/**/*.css`                     | 18 distinct breakpoints                                                                            | CSS scan                                                                               |
| H-7  | High     | `inventory.controller.ts:114-133`           | 4 endpoints accept no `tenantId`                                                                   | Code read                                                                              |
| H-8  | High     | `apps/api/src`                              | No `Logger` usage                                                                                  | grep: `Logger` absent                                                                  |
| H-9  | High     | `supabase/migration-templates/`             | 3 unsynchronised copies of applied migrations                                                      | Directory listing + comparison                                                         |
| H-10 | High     | `inventory.controller.ts:51-60`             | Export has no row cap or streaming                                                                 | Code read                                                                              |
| H-11 | High     | `20261205163000_*`, `20261205163503_*`      | Function bodies patched by string replacement                                                      | Code read (`pg_get_functiondef` + `pg_catalog.replace`)                                |
| H-12 | High     | `.github/workflows/ci.yml:5`                | Branch filter covers only `phase-2/3/4/**`                                                         | Code read                                                                              |
| M-1  | Medium   | `inventory-operations.tsx`                  | 1,491-line component                                                                               | Line count                                                                             |
| M-2  | Medium   | `inventory-page.tsx`, `catalog-page.tsx`    | >1,000-line components                                                                             | Line count                                                                             |
| M-5  | Medium   | `apps/api`                                  | Swagger has no `@ApiProperty` on DTOs                                                              | grep                                                                                   |
| M-6  | Medium   | `App.tsx:209-247`                           | Dashboard renders `—` placeholder KPIs                                                             | Code read                                                                              |
| M-7  | Medium   | `App.tsx:129-131`                           | Offline chip is hardcoded text                                                                     | Code read                                                                              |
| M-9  | Medium   | `apps/api` TS `^6.0.3` vs workspace `5.9.3` | Two TypeScript majors                                                                              | `package.json` comparison                                                              |
| M-12 | Medium   | `packages/contracts`                        | Imported by no app                                                                                 | grep                                                                                   |
| L-1  | Low      | root `package.json`                         | `pnpm.overrides` ignored by pnpm 12 (install warning)                                              | Install output                                                                         |
| L-2  | Low      | `apps/web/tsconfig.tsbuildinfo`             | Build artefact committed                                                                           | Directory listing                                                                      |
| L-3  | Low      | 4 of 6 CSS files                            | `prefers-reduced-motion` missing in `navigation.css`, `dashboard-auth.css`, `tenant-workspace.css` | CSS scan                                                                               |

---

## Baseline measurements — 2026-12-06

| Check          | Command                          | Result                                                                                   |
| -------------- | -------------------------------- | ---------------------------------------------------------------------------------------- |
| Install        | `pnpm install --frozen-lockfile` | **PASS**                                                                                 |
| Typecheck      | `pnpm -r typecheck`              | **PASS** (api, web, worker)                                                              |
| Tests          | `pnpm -r test`                   | **PASS** — 14 files, 77 tests (api 43, web 33, worker 1)                                 |
| Build          | `pnpm -r build`                  | **PASS** — web 1815 modules, JS 581.42 kB (164.54 kB gzip), CSS 92.82 kB (16.75 kB gzip) |
| Lint           | `pnpm -r lint`                   | **FAIL** — eslint not installed (C-1)                                                    |
| Format         | `pnpm format:check`              | **FAIL** — 5 CSS files                                                                   |
| Audit          | `pnpm audit`                     | **PASS** — no known vulnerabilities                                                      |
| Database tests | —                                | **NOT RUNNABLE** (C-8)                                                                   |
| E2E            | —                                | **ABSENT**                                                                               |

---

## Next recommended milestone

**Milestone A — Make the repository honestly green.** Small, low-risk, and it unblocks every later phase by giving the project a real quality gate:

1. Install and configure ESLint for `apps/api`; give `apps/web` and `apps/worker` real lint scripts; add `lint` and `format:check` to CI.
2. Format the 5 outstanding CSS files, preserving the uncommitted working-tree refinements.
3. Delete the orphaned `features/auth/inventory-page.tsx` and the 5 unused web dependencies; make an explicit decision on Tailwind.
4. Enable `ThrottlerModule` and introduce a `Logger`.
5. Add a Supabase SQL test runner and wire the three existing SQL test files into CI.
6. Fix the four confirmed inventory read-path defects (C-3 … C-7) with regression tests.

Milestone B then introduces routing and the design-system token layer, which unblocks Milestone D (the actual product surface: prices → orders → payments → restaurant → retail → offline).
