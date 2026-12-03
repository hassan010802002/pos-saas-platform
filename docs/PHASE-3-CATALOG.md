# Phase 3 — Shared Catalog Foundation

## Scope

Phase 3 establishes the tenant-aware catalog shared by the Restaurant and Retail verticals. It adds the database model, row-level authorization, authenticated API endpoints, cursor-based product listing, and the first Web catalog workspace.

This increment is the catalog foundation, not the complete POS. Inventory balances, stock movements, sales, orders, cashier shifts, payment capture, offline synchronization, and production printing remain separate phases.

## Database model

All records are tenant-owned. The migration is additive and does not modify or delete Phase 2 tenant, membership, branch, or auth data.

- `catalog_categories`: vertical-specific hierarchy, unique slug per tenant and vertical, with cycle prevention, active-parent validation, and protection against archiving a parent while active child categories remain.
- `catalog_products`: common sellable product record with SKU/barcode, unit, inventory tracking flag, and activation state.
- `catalog_product_categories`: many-to-many product/category assignment, protected by composite tenant + vertical foreign keys.
- `catalog_product_variants`: product variants with attributes, SKU, and barcode.
- `catalog_modifier_groups` and `catalog_modifier_options`: restaurant-only customization/modifier model.
- `catalog_prices`: tenant default or branch-specific product/variant price, currency, and effective window. A GiST exclusion constraint prevents overlapping active price periods for the same scope while allowing back-to-back scheduled prices. The price table is a data foundation; price maintenance endpoints/screens are not yet implemented in this increment.
- `catalog_branch_availability`: per-branch sellability override for products and variants. The table is ready for the POS/inventory integration; dedicated maintenance endpoints are a later increment.

Composite foreign keys prevent cross-tenant references and prevent a product from being assigned to a category from another tenant or vertical. Product-level and variant-level SKUs/barcodes share a tenant namespace; advisory-lock-backed triggers prevent cross-table duplicates during concurrent writes. Trigram indexes support the API's substring search on product and category names. Variant price and availability rows must reference a variant belonging to the same product and tenant.

## Authorization model

- All eight new public tables have RLS enabled.
- `anon` has no table privileges. `authenticated` has explicit least-privilege grants; RLS policies make the row- and operation-level decision. Physical DELETE is intentionally withheld for catalog records; records are archived using `is_active` so future order/inventory history is not destroyed.
- Tenant ownership is immutable after insert. Cross-tenant moves are rejected by database triggers even when the same operator belongs to both tenants.
- Reads require an active tenant membership and an enabled vertical. Branch-specific data additionally requires access to an active branch.
- Catalog writes require owner, admin, or manager membership. Branch managers may manage branch prices and availability only for assigned active branches; owner/admin may manage tenant defaults and any active branch.
- Restaurant modifiers are visible and writable only for restaurant products.
- The API forwards the verified caller access token to Supabase. It does not use a service-role key for tenant requests.

## API

All routes are under `/api/v1/tenants/:tenantId/catalog` and require a valid Supabase access token:

| Method | Route                                  | Purpose                                                                   |
| ------ | -------------------------------------- | ------------------------------------------------------------------------- |
| GET    | `/categories?vertical=restaurant`      | List active categories (up to 200) for the selected vertical              |
| POST   | `/categories`                          | Create category                                                           |
| PATCH  | `/categories/:categoryId`              | Update category                                                           |
| GET    | `/products?vertical=retail&limit=40`   | List products using keyset pagination                                     |
| GET    | `/products?vertical=retail&cursor=...` | Continue after a stable `(created_at, id)` cursor                         |
| POST   | `/products`                            | Atomically create a product and its category links through an invoker RPC |
| PATCH  | `/products/:productId`                 | Update product                                                            |
| POST   | `/products/:productId/variants`        | Create product variant                                                    |

The tenant id in the URL is not trusted as authorization. PostgreSQL RLS and composite constraints enforce the actual membership and tenant boundary. Product pagination orders by `created_at DESC, id DESC`; the opaque cursor is validated and bound to the current tenant, vertical, search term, and inactive-record filter before use.

## Web

The dashboard sidebar now opens the catalog workspace. The first screen supports:

- Switching between the tenant's enabled Restaurant/Retail verticals.
- Searching and keyset-loading products.
- Listing categories.
- Creating products and categories for users with owner/admin/manager roles.
- Read-only mode for other memberships.

Other sidebar modules remain visibly disabled until their phases are implemented.

## Migration and release checks

Migration: `20261202170000_phase_3_catalog_foundation.sql`.

Before promoting to production, verify:

1. The linked Supabase project ref is exactly `wfgytxqaddbgfulqyacd` (never the legacy POS/printing project).
2. The migration is applied once and listed in `supabase_migrations.schema_migrations`.
3. Security Advisor reports no new security lints. The existing Auth leaked-password-protection warning is a Dashboard Auth setting and must be resolved separately.
4. Run RLS tests for two tenants, unsupported verticals, inactive branches, cashier/viewer read-only access, manager branch assignment, and owner/admin tenant-wide scope.
5. Run `pnpm install --frozen-lockfile`, `pnpm -r typecheck`, `pnpm -r test`, `pnpm -r build`, `pnpm format:check`, and `pnpm audit` from the repository root using Node.js 26.14.0 and pnpm 12.25.1.
6. Test actual sign-in, tenant selection, category creation, product creation (including atomic category links), product listing, and pagination with a Supabase Auth user in the browser.
7. Confirm the authenticated user cannot physically delete catalog records or change a row's `tenant_id`, including a user who is a member of two tenants.

The included schema verification script checks RLS, grants, RPC exposure, indexes, and tenant-immutability triggers. It is not a substitute for multi-user JWT-level RLS tests, a local monorepo build, or real HTTP integration tests. Do not call this release production-ready until those checks pass.
