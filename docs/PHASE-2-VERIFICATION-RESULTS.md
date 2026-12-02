# Phase 2 — Verification results

Verified on 2026-12-02 against the dedicated Supabase project `wfgytxqaddbgfulqyacd` only.

## Cloud project

- State: `ACTIVE_HEALTHY`
- Region: `eu-west-3`
- PostgreSQL: `17.12.0.002`
- Applied migrations:
  - `20261202145000_phase_2_tenant_auth_foundation`
  - `20261202145406_restrict_branch_visibility_to_active_branches`
- Four tenant foundation tables exist and each has RLS enabled.
- Authenticated role has SELECT only on the four tables; direct INSERT, UPDATE, and DELETE are not granted.
- `anon` cannot SELECT tenant tables and cannot execute the tenant creation RPC.
- Only `authenticated` can execute `public.create_tenant_with_owner`.
- Private helper functions have a fixed empty `search_path` and explicit grants.

## Database tests actually executed

All test data was inserted inside explicit transactions and rolled back. No synthetic users, tenants, branches, or memberships remain in the project.

1. Two synthetic identities were placed in separate tenants. As the first authenticated identity, RLS returned exactly one tenant, one explicitly assigned branch, its own membership, and its own branch-membership row. It did not expose the other tenant or unassigned branch.
2. `public.create_tenant_with_owner` was invoked under an authenticated database role. It atomically created one tenant, one active owner membership, one initial branch, and one owner-to-branch assignment. All four rows were visible to the caller under RLS within the same transaction.
3. A cashier assigned to both an active and an inactive branch saw only the active branch after the second migration.
4. Post-test row counts are zero in all four application tables.
5. Supabase Security Advisor returned no findings. Performance Advisor currently reports six unused indexes because the new tables are empty and no workload has used them yet; they are retained because they support membership filters and foreign-key/cascade access paths.

## Still required before production

- Run real Supabase Auth sign-up/sign-in from the local Web app and verify the hosted ES256 JWT through the NestJS API.
- Run HTTP-level tenant creation and membership listing with two real Auth users.
- Run API, Web, and Worker `typecheck`, unit tests, and production builds from the local checkout after applying this source patch.
- Review production Auth redirect allowlist, email confirmation, SMTP, password strength, and MFA settings.
- Complete a separate penetration/security review before storing operational or payment data.

Passing the database-level RLS simulation does not replace real Auth/JWT and HTTP integration tests.
