# POS SaaS Platform

Greenfield multi-tenant SaaS POS for restaurant and retail operations.

## Stack

- Web: React 19, TypeScript, Vite, TanStack Query, Zustand, Dexie.
- API: NestJS, TypeScript, Supabase Auth and PostgreSQL.
- Worker: BullMQ and Redis.
- Database: Supabase PostgreSQL with versioned SQL migrations and RLS.
- Package manager: pnpm 12.25.1.
- Runtime: Node.js 26.14.0 (`.nvmrc`).

## Current delivery status

- Phase 1: monorepo and engineering foundation.
- Phase 2: Supabase Auth verification, tenant membership model, branch scope, onboarding, and database-enforced RLS. Database migrations are already applied to the dedicated `POS SaaS Platform` Cloud project.
- Phase 3 onward: catalog, inventory, POS sales, cash sessions, payment orchestration, offline sync, and worker processors remain future implementation work.

The Phase 2 dashboard is still the engineering shell; it is not yet a production POS terminal.

## Dedicated Supabase Cloud project

- Project: `POS SaaS Platform`
- Project ref: `wfgytxqaddbgfulqyacd`
- Region: `eu-west-3`
- Database: PostgreSQL 17.12
- URL: `https://wfgytxqaddbgfulqyacd.supabase.co`

This is separate from the legacy POS/printing project. Do not link or push migrations to the legacy project `rczrpinafwufowltfoym`.

The following migrations are already applied to the dedicated Cloud project and are included in this repository patch:

- `20261202145000_phase_2_tenant_auth_foundation`
- `20261202145406_restrict_branch_visibility_to_active_branches`

When applying future migrations from the local repository, first confirm the linked project ref is `wfgytxqaddbgfulqyacd`.

## Local setup

1. Install Node.js 26.14.0 and pnpm 12.25.1.
2. Copy `.env.example` to the repository-root `.env`. The root `.env` is ignored by Git.
3. Keep the supplied Supabase URL and publishable key for this Cloud project. Keep `SUPABASE_JWT_SECRET` empty for the hosted project; the API verifies user JWTs through the asymmetric JWKS endpoint.
4. Set a strong local `REDIS_PASSWORD` and make `REDIS_URL` use the same password. Never commit the resulting `.env`.
5. Start Redis with `pnpm infra:up`.
6. Install dependencies with `pnpm install --frozen-lockfile`.
7. Start the workspaces with `pnpm dev`.

For Supabase Auth email redirects, configure the local Web origin in the new project's Authentication → URL Configuration:

- Site URL: `http://localhost:5173`
- Redirect URL: `http://localhost:5173`

Add `http://127.0.0.1:5173` only if you actually use that hostname. Configure the production HTTPS origin before deployment. Do not use a broad redirect wildcard in production.

## Validation commands

```powershell
pnpm format:check
pnpm -r typecheck
pnpm -r test
pnpm -r build
pnpm audit
```

CI runs typecheck, workspace tests, build, and audit with a frozen lockfile install. Execute these commands from the actual local checkout after applying the patch; a Cloud SQL migration success does not prove the frontend/API integration builds on your workstation.

## Phase 2 API

- `GET /api/v1/health` — public liveness endpoint.
- `GET /api/v1/auth/me` — verified Supabase user identity.
- `GET /api/v1/tenants` — current user's active memberships and branch assignments under RLS.
- `POST /api/v1/tenants` — creates a tenant, owner membership, first branch, and owner-to-branch assignment in one database transaction.

Example `POST /api/v1/tenants` body:

```json
{
  "name": "Example Store Group",
  "slug": "example-store-group",
  "enabledVerticals": ["restaurant", "retail"],
  "branchName": "Main Branch",
  "branchCode": "MAIN"
}
```

The user ID is not accepted from the browser. The database derives the owner from the verified request's `auth.uid()`.

## Security invariants

- Hosted API access tokens are verified using the project's JWKS endpoint; issuer, audience, signature, expiry, role, and subject are checked.
- Legacy HS256 is permitted only for explicitly configured local/test Supabase loopback environments. Never set `SUPABASE_JWT_SECRET` for the hosted project or in staging/production.
- The user identity comes from the signed JWT `sub`; user-editable metadata is not used for authorization.
- Normal tenant API operations forward the caller's access token and use the publishable key. They do not use a service-role/secret key.
- All four tenant foundation tables have RLS enabled. Browser roles have SELECT only; writes are intentionally withheld pending audited domain commands.
- Private RLS helpers live in the unexposed `private` schema, use a fixed empty `search_path`, and check `auth.uid()`.
- Branch visibility requires an active branch and explicit membership, except owner/admin tenant-wide branch scope.

See `docs/PHASE-2-VERIFICATION-RESULTS.md` for the database checks actually executed and the remaining real JWT/HTTP release gates.
