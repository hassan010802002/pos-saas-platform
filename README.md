# POS SaaS Platform

Greenfield Multi-Tenant SaaS POS platform for Restaurant and Retail operations.

## Stack
- Web: React, TypeScript, Vite, TanStack Query, Zustand, Dexie
- API: NestJS, TypeScript, Supabase Auth and PostgreSQL
- Workers: BullMQ and Redis
- Database migrations: Supabase CLI SQL migrations

## Local setup
1. Install Node.js 22 LTS and pnpm 10.25.0.
2. Copy `.env.example` into the required app environment files and fill local-only values.
3. Run `pnpm install`.
4. Start local Supabase using `pnpm supabase:start` after installing Docker Desktop.
5. Start Redis with `docker compose up -d` after setting `REDIS_PASSWORD` in a local `.env`.
6. Run `pnpm dev`.

See `docs/PHASE-1-STATUS.md` for scope and outstanding verification.

## Security
Never expose Supabase secret/service-role keys in browser code. All tenant and branch access must be validated server-side and enforced by PostgreSQL RLS. Do not connect this scaffold to a production database until an approved project is selected and reviewed.
