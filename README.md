# POS SaaS UI fixes

This patch is based on the uploaded `pos-saas-platform-main.zip`.

## Changed files

- `apps/web/src/features/catalog/catalog-page.tsx`
  - Added inline edit forms for existing products and categories.
  - Product edits use the existing `PATCH /tenants/:tenantId/catalog/products/:productId` endpoint and update name, SKU, barcode, unit code, inventory tracking, and active state.
  - Category edits use the existing `PATCH /tenants/:tenantId/catalog/categories/:categoryId` endpoint and update name, slug, and active state.
  - Invalidates catalog queries after successful saves.
- `apps/web/src/features/catalog/catalog.css`
  - Uses the available content width instead of constraining catalog forms and lists to narrow fixed widths.
  - Adds responsive layouts for edit forms and row actions.
- `apps/web/src/features/inventory/inventory.css`
  - Balances the inventory dashboard and operations columns.
  - Removes the unnecessary 920px cap from the movement workspace.
  - Standardizes responsive sizing, form controls, and spacing across inventory panels and operation tabs.

## Apply

Copy the changed files into the project root, preserving their folder structure. Only the three files listed above are included in this patch.

## Verification

The API already contains the product/category PATCH routes and matching update DTOs/services. Automated typecheck, tests, and build were not run in this environment because the package manager/dependencies could not be started here. Run locally:

```powershell
pnpm --filter web typecheck
pnpm --filter web test
pnpm --filter web build
```
