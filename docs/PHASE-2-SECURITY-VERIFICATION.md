# Phase 2 — Security Verification Checklist

## Completed database-level checks (2026-12-02)

These checks were executed against the dedicated Cloud project `wfgytxqaddbgfulqyacd` only. See `PHASE-2-VERIFICATION-RESULTS.md` for detailed evidence.

- [x] The four tenant foundation tables exist and have RLS enabled.
- [x] Authenticated roles have SELECT-only grants on those tables.
- [x] Anonymous roles cannot read tenant tables or call tenant provisioning.
- [x] Tenant provisioning derives the owner from `auth.uid()` and creates tenant, owner membership, first branch, and branch assignment atomically.
- [x] RLS simulation with two identities in separate tenants returns only the current user's tenant and branch-scoped membership rows.
- [x] Non-admin members cannot see unassigned branches.
- [x] Inactive branches are hidden even when a branch-membership row exists.
- [x] Synthetic test data was rolled back; all four application table row counts are zero.
- [x] Supabase Security Advisor reported no security lints after migration.

## Remaining real-user / HTTP release gates

These require running the updated source in the user's local checkout and using actual Supabase Auth sessions. Database claim simulation is not a substitute for signed JWTs.

- [ ] Sign up and sign in through Supabase Auth in the Web application.
- [ ] Verify an actual hosted ES256 JWT through the NestJS API; confirm missing, expired, wrong-issuer, wrong-audience, anonymous, and malformed tokens are rejected.
- [ ] Confirm unauthenticated `GET /api/v1/auth/me` returns `401`.
- [ ] Create Tenant A with User A and Tenant B with User B via the HTTP API.
- [ ] Verify each user's `GET /api/v1/tenants` response contains only their own memberships.
- [ ] Verify User A cannot access Tenant B or its branches, memberships, or branch-membership rows through the Data API.
- [ ] Verify direct browser `INSERT`, `UPDATE`, and `DELETE` attempts on the four foundation tables are denied.
- [ ] Verify duplicate tenant slugs and duplicate branch codes fail without partial rows.
- [ ] Confirm Supabase Auth Site URL and Redirect URLs are configured for the actual application origin.
- [ ] Run full workspace typecheck, tests, builds, and dependency audit locally and in GitHub Actions.

## Release gate

Do not connect production users, operational data, or payment processing until every remaining real-user/HTTP release gate is complete and the production environment has been reviewed. The current foundation does not yet implement staff invitations, role changes, subscription quotas, or audited administrative mutations.
