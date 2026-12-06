# POS SaaS Platform

A multi-tenant point-of-sale platform for restaurant and retail operations. The repository is a pnpm monorepo containing a React web application, a NestJS API, shared packages, a worker foundation, and Supabase database migrations.

## Workspace map

| Path                    | Purpose                                                                  |
| ----------------------- | ------------------------------------------------------------------------ |
| `apps/web`              | React 19 + Vite user interface, catalog and inventory workspaces         |
| `apps/api`              | NestJS API, tenant/branch authorization, catalog and inventory endpoints |
| `apps/worker`           | Node worker foundation; queues/jobs are not registered yet               |
| `packages/contracts`    | Shared API contracts                                                     |
| `packages/shared-types` | Shared TypeScript types                                                  |
| `supabase/migrations`   | Versioned PostgreSQL schema, constraints, RLS and RPC changes            |
| `supabase/tests`        | Database policy and workflow tests                                       |
| `docs`                  | Engineering notes and operational guidance                               |

## Requirements

- Node.js `26.14.0` (see `.nvmrc`)
- pnpm `12.25.1` (see `packageManager` in the root `package.json`)
- Docker Desktop, when running the local Redis/Supabase infrastructure

Install the pinned package manager and dependencies:

```bash
corepack enable
corepack prepare pnpm@12.25.1 --activate
pnpm install --frozen-lockfile
```

## Local development

Create the local environment file from `.env.example` and provide the required values locally. Never commit secrets or put Supabase service-role credentials in browser variables.

```bash
pnpm dev
```

The monorepo runs the workspace development scripts in parallel. Local infrastructure can be started with:

```bash
pnpm infra:up
```

## Quality commands

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
```

The web and worker lint scripts currently state that lint is not configured. Do not treat those scripts as lint validation. Worker runtime is currently only a startup foundation; the package includes BullMQ/Redis dependencies, but no production queue processors are registered yet.

## Current product areas

- Tenant and branch workspaces with role-aware access.
- Product and category catalog management.
- Inventory balances by branch and vertical.
- Stock movement history and stock adjustments.
- Branch transfers, cycle counts, approval workflow and inventory audit history.
- Arabic/English interface direction and locale-aware formatting.

## Database safety

The platform is multi-tenant. Keep tenant and branch scope enforced in API authorization and PostgreSQL RLS/constraints. Treat stock movements as ledger records; never calculate balances from arbitrary UI values or modify historic movements to correct stock.

Before applying migrations to a connected Supabase project:

1. Verify the target project reference.
2. Compare migration history with the repository.
3. Review security/performance advisors and RLS policies.
4. Back up and validate destructive or data-changing operations.

Never expose `service_role` or database credentials in browser code. Configure Auth leaked-password protection and keep private administration tables outside exposed API schemas with explicit access controls.
