# ADR-006: Supabase database access

- Status: Accepted, implementation details pending security tests
- Decision: SQL migrations are the schema source of truth. Browser clients use publishable keys and RLS. Backend user-scoped access must preserve the verified user JWT when relying on RLS. Privileged server access is limited and audited.
- ORM: Do not adopt a bypass-RLS Prisma connection as the default tenant data path.
