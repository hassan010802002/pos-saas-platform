# POS SaaS Platform – Warehouse & Catalog UI patch

Applied to the uploaded `pos-saas-platform-main(1).zip` snapshot only. No GitHub branch or remote Supabase project was changed.

## Changes

- Renamed the navigation item and warehouse screen heading from `المخزون` / `إدارة المخزون` to `المخزن` / `إدارة المخزن`.
- Removed the movement-history panel from the balances view and added a dedicated `حركات المخزن` tab.
- Changed the movements API response to a bounded page (`items`, `nextCursor`, `hasMore`, `pageSize`) and added keyset pagination ordered by `created_at DESC, id DESC`.
- Added incremental loading in the warehouse movement tab (30 rows per request, capped server-side at 100); the UI no longer renders an unbounded history list alongside stock balances.
- Updated CSV export to consume the paginated API response while retaining the latest-100 export behavior.
- Removed the narrow 760px form width constraint that caused the large unused blank area in the product/category forms; forms now use the available card width with a responsive centered card.
- Updated the inventory page test heading expectation and added English locale strings for the warehouse terminology and movement pagination.

## Validation

- TypeScript/TSX syntax transpilation passed for all changed TypeScript files.
- Full `pnpm -r typecheck`, tests and production build were not run: package installation could not be completed in this environment because access to `registry.npmjs.org` failed (DNS/network unavailable). Run them locally after installing dependencies.

## Important scope notes

- This patch changes application source only; it does not apply or create a Supabase migration.
- Stock balances are still fetched with the existing 200-item cap. A separate end-to-end stock-balance pagination change is still needed before claiming support for arbitrarily large catalogs.
- The user/company profile screens are not added in this patch. Recommended sequencing: define profile/settings data contracts and ownership boundaries now; implement the full user profile and company/store profile in the identity/company-settings phase, before billing and advanced tenant administration depend on them.
