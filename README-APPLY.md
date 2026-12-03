# Registration profile patch

This patch updates the existing React sign-in/sign-up screen and adds a database-backed user profile identity record.

## Files

- `apps/web/src/features/auth/sign-in-page.tsx` — new registration form and UX.
- `apps/web/src/features/auth/auth-context.tsx` — passes signup metadata to Supabase Auth and handles safe Arabic feedback.
- `apps/web/src/features/auth/registration-validation.ts` — username/name/phone validation and Egyptian mobile normalization.
- `apps/web/src/features/auth/auth.css` — registration layout additions. Append this content to the existing `auth.css`; do not replace its current styles.
- `apps/web/src/features/auth/sign-in-page.spec.tsx` — signup and validation tests.
- `supabase/migration-templates/signup_identity_profiles.sql` — database migration template.

## Apply safely

1. Copy the four web source/test files into the same paths in the local repository.
2. Append the contents of `apps/web/src/features/auth/auth.css` to the current `apps/web/src/features/auth/auth.css`.
3. Create the migration using the Supabase CLI so the timestamp follows the migrations already in your local project:

   ```bash
   supabase migration new signup_identity_profiles
   ```

4. Copy `supabase/migration-templates/signup_identity_profiles.sql` into the generated migration file.
5. Review that the local `supabase/migrations` folder contains the previously applied Phase 4 migration before pushing. The connected cloud project already records `20261203122016 phase_4_inventory_ledger`; do not recreate or re-run that migration.
6. Verify the generated migration and web tests, then dry-run and push:

   ```bash
   pnpm --filter web test -- sign-in-page.spec.tsx
   pnpm --filter web typecheck
   supabase migration list
   supabase db push --linked --dry-run
   supabase db push --linked
   ```

   The DB migration and web release must be deployed together. Do not apply the SQL while the old signup UI is still the active client: the database trigger intentionally requires the new profile fields for newly-created auth users.

## Data and security behavior

- Existing Auth users are preserved. The migration creates a profile row for each existing user and derives `full_name` from metadata or the email local-part. Existing users are not assigned an artificial username or phone.
- New registrations must submit full name, username, and phone metadata. The database validates those fields and enforces case-insensitive username uniqueness and canonical E.164 phone uniqueness.
- Supabase Auth continues to enforce unique email addresses. The application uses email signup; phone is stored as a profile identity field, not enabled as an Auth phone credential, so no SMS provider is required by this change.
- Profile rows are readable only by their owner through RLS. Browser clients receive no INSERT, UPDATE, or DELETE permission on the profile table.
- Password confirmation is client-side only and is never sent to Supabase.

## Scope notes

This change does not implement profile editing or username-based login. It also does not expose a public "is this phone/username registered?" endpoint, avoiding a simple account-enumeration API. A uniqueness conflict is reported with a safe general message.
