# ADR-002: Shared-schema multi-tenancy

- Status: Accepted, pending detailed threat-model review
- Decision: Shared PostgreSQL schema with tenant_id on tenant-owned records, composite foreign keys where needed, tenant-aware unique constraints, and RLS.
- Security: API authorization and database RLS are both required. Do not trust tenant_id or branch_id from the browser without membership validation.
- Privileged access: Avoid service-role/BYPASSRLS for normal tenant operations.
