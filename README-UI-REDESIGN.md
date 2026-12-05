# POS SaaS UI/UX redesign patch

This patch reorganizes the catalog and inventory workspaces without changing API contracts, database schema, authorization rules, or inventory business logic.

## Files

- `apps/web/src/styles.css` — remove the visible nested sidebar scrollbar while preserving sidebar scrolling and prevent horizontal page overflow.
- `apps/web/src/features/catalog/catalog-page.tsx` and `catalog.css` — separate product browsing, category browsing, product creation, and category creation into focused tabs.
- `apps/web/src/features/inventory/inventory-page.tsx` and `inventory.css` — separate stock overview, stock movement entry, and Phase 4B operations into focused workspaces; show stock balances and movement history side-by-side on wide screens; style Phase 4B controls consistently.
- `apps/web/src/features/inventory/inventory-page.spec.tsx` — update the inventory page test for the new default stock view and movement tab.

## Apply

Copy the files in this patch into the project root, preserving the folder structure. Back up the corresponding files first.

This patch expects the Phase 4B inventory implementation to already exist, including:

`apps/web/src/features/inventory/inventory-operations.tsx`

The file above is intentionally not included because this UI patch does not modify its business logic.

## Verify locally

From the monorepo root, using the project's pinned Node.js and pnpm versions:

```powershell
pnpm --filter web typecheck
pnpm --filter web test
pnpm --filter web build
```

Then check at desktop widths around 1366px and 1920px, tablet widths around 768px, and mobile widths around 390px. The page should have one primary browser scrollbar; the sidebar remains wheel-scrollable but no longer shows its own scrollbar.
