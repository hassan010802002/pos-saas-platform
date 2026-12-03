# POS SaaS Platform Engineering Docs

This repository is a greenfield Multi-Tenant SaaS POS platform for Restaurant and Retail operations.

## Phase 1 scope

- Monorepo and workspace foundation
- React/Vite frontend shell
- NestJS API bootstrap and health endpoint
- Redis local infrastructure
- Supabase project integration is intentionally not linked to an existing project in this scaffold
- CI checks and architecture records

## Safety boundaries

- Never use production credentials in local development.
- Never expose Supabase secret/service-role keys in browser code.
- Tenant identity and branch scope must be verified server-side and enforced in PostgreSQL.
- No database migration is applied to an existing Supabase project until that project is explicitly selected for the new platform and reviewed.
