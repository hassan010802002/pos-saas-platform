# POS SaaS Platform — Unified UI Theme Patch

This is an overlay patch for the Phase 3 working tree. It does not include or replace database migrations, API services, authentication provider logic, tenant authorization, or environment files.

## Apply

1. Make a backup or commit your current local changes.
2. Extract this ZIP into the repository root (`pos-saas-platform`).
3. Allow these matching paths to be replaced.
4. From the repository root, run:

```powershell
pnpm --filter "./apps/web" test
pnpm --filter "./apps/web" typecheck
pnpm --filter "./apps/web" build
```

Then run the workspace checks:

```powershell
pnpm -r test
pnpm -r typecheck
pnpm -r build
```

## Main changes

- Centralized design tokens and a light enterprise visual language in `apps/web/src/styles.css`.
- Shared dark-navy navigation rail with an accessible responsive horizontal navigation layout on smaller screens.
- Updated dashboard surfaces, welcome banner, metrics, module list, typography, status chips, and responsive breakpoints.
- Catalog cards, lists, form fields, buttons, empty states, and feedback messages now use the same theme tokens.
- Simplified visible Arabic labels and removed unexplained implementation jargon from dashboard and catalog descriptions.
- Redesigned sign-in and sign-up as a two-panel responsive experience, with a matching brand panel, clearer form hierarchy, password visibility toggle, and signup password hint.
- Added a focused unit test for the password visibility control.

## Deliberately unchanged

- Supabase Auth calls and session behavior.
- Tenant and branch access control.
- Catalog API contracts, query keys, payloads, pagination, and mutations.
- Database schema, RLS, policies, and migrations.
- Dependencies and runtime configuration.

## Verification performed while preparing the patch

- TypeScript/TSX transpilation syntax checks: passed for all supplied TS/TSX files.
- CSS brace/comment/string balance checks: passed for all supplied CSS files.
- All CSS custom properties used by the patch are defined in the shared token set.
- Existing sign-in form labels and submit button names are preserved for the current tests.

The full Vitest suite, TypeScript typecheck, Vite production build, and browser visual regression were not run in this environment. Run the commands above after applying the patch.
