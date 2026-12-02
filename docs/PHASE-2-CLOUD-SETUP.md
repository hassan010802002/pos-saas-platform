# Phase 2 — Dedicated Supabase Cloud configuration

Project: `POS SaaS Platform`  
Project ref: `wfgytxqaddbgfulqyacd`  
Region: `eu-west-3`  
Database: PostgreSQL 17.12  

This project is separate from the legacy `My Project` POS/printing database.

## Environment values

Copy `.env.example` to the repository-root `.env` and set the following values. Keep `.env` ignored by Git.

```dotenv
APP_ENV=local
PORT=3000
CORS_ORIGINS=http://localhost:5173
SUPABASE_URL=https://wfgytxqaddbgfulqyacd.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_HML8Xl-BUXdZeI12nWG-6Q_3VXinCSY
SUPABASE_JWKS_URL=https://wfgytxqaddbgfulqyacd.supabase.co/auth/v1/.well-known/jwks.json
SUPABASE_JWT_SECRET=
REDIS_URL=redis://:YOUR_LOCAL_REDIS_PASSWORD@127.0.0.1:6379
VITE_API_BASE_URL=http://localhost:3000/api/v1
VITE_SUPABASE_URL=https://wfgytxqaddbgfulqyacd.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_HML8Xl-BUXdZeI12nWG-6Q_3VXinCSY
```

The Supabase publishable key is intended for browser use with RLS enabled. Never put a Supabase secret/service-role key in a `VITE_` variable or any browser bundle. `SUPABASE_JWT_SECRET` must remain empty for this hosted project; the API verifies hosted access tokens through the project's asymmetric JWKS endpoint.

## Supabase Auth URL configuration

In Supabase Dashboard → Authentication → URL Configuration:

- Set Site URL to `http://localhost:5173` for local web development.
- Add `http://localhost:5173` to Redirect URLs (and `http://127.0.0.1:5173` only if you use that host too).
- Before production, replace/add the actual production HTTPS origin. Do not use a broad wildcard in production unless there is a clear deployment need.

The Web sign-up flow sets `emailRedirectTo` to the current web origin. If email confirmation is enabled, users must confirm their email before the client receives a signed-in session.

## Database migrations applied

These exact migrations have been applied to this cloud project and are included under `supabase/migrations/`:

- `20261202145000_phase_2_tenant_auth_foundation`
- `20261202145406_restrict_branch_visibility_to_active_branches`

Do not re-apply them manually. Once this patch is merged locally, `supabase migration list` should show these versions on the remote side. Never link this repository to the legacy `rczrpinafwufowltfoym` project for a migration push.

## First run

1. Set the environment variables above in the ignored root `.env`.
2. Start Redis: `pnpm infra:up`.
3. Install dependencies: `pnpm install --frozen-lockfile`.
4. Start the API and Web app with the workspace dev commands.
5. Register the first user through the Web sign-up screen.
6. Sign in; the first user without memberships can create the initial tenant and branch. The database assigns that user the owner membership from `auth.uid()`.
7. Verify `GET /api/v1/auth/me`, `GET /api/v1/tenants`, and `POST /api/v1/tenants` with a real access token.

The cloud database schema and database-level tenant isolation have been verified. The final real-browser sign-up and API HTTP flow must still be run from the local checkout after the environment values are saved.
