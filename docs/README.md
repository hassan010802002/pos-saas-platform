# POS SaaS Platform — Engineering Notes

## Current architecture

The repository is a TypeScript monorepo:

- `apps/web`: React + Vite application for tenant staff.
- `apps/api`: NestJS API enforcing tenant and branch scope.
- `apps/worker`: worker bootstrap only; no queue processors are registered.
- `packages/contracts` and `packages/shared-types`: shared contracts/types.
- `supabase/migrations`: PostgreSQL schema, constraints, functions and RLS policies.
- `supabase/tests`: database workflow and authorization tests.

## Current functional areas

- Multi-tenant workspaces and membership roles.
- Branch assignments and active-branch visibility.
- Restaurant/retail catalog categories, products, variants and prices.
- Branch inventory balances and immutable stock movement ledger.
- Branch-to-branch transfers posted atomically.
- Stock-count sessions with submit/review/reconcile workflow.
- Adjustment requests with approval and audit events.
- Audit history for privileged inventory actions.

Use the API and the database migrations as the source of truth for exact behavior. UI labels should explain the business action and must not expose internal table/foreign-key names to staff.

## Local development baseline

- Node.js: `26.14.0` (`.nvmrc`).
- pnpm: `12.25.1` (`packageManager` in root `package.json`).

```bash
corepack enable
corepack prepare pnpm@12.25.1 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Run quality checks:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
```

`apps/web` and `apps/worker` currently have placeholder lint scripts; linting is not configured there. The worker is a foundation only and must not be described as running inventory background jobs until processors are implemented.

## Connected Supabase project

The connected project selected during this review is `POS SaaS Platform` (`wfgytxqaddbgfulqyacd`, region `eu-west-3`). Its migration ledger matches the 13 migration files included in the reviewed archive at the time of review.

Security follow-up is required: the Supabase project advisor reports `private.platform_super_admins` with Row Level Security disabled. Do not enable RLS blindly; first design and test the intended policies and ensure that the private schema is not exposed through the Data API. Auth leaked-password protection is also reported disabled.

## Safety and data integrity

- Never put service-role keys in Vite environment variables or browser bundles.
- Enforce tenant and branch ownership on the server and in PostgreSQL policies/constraints.
- Keep stock movement records immutable; corrections should create audited ledger entries.
- Keep transfer source/destination movements atomic and idempotent.
- Do not remove unused indexes based solely on a short observation window.
- Avoid fabricated/demo values in the operational interface; empty, pending and unavailable states must be explicit.
