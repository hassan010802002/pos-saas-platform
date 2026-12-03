# Phase 4B Web test fix

Replace `apps/web/src/features/inventory/inventory-page.spec.tsx` with the file at that path in this patch.

Change: the branch option assertion is now scoped to the branch combobox using Testing Library `within`, avoiding a global role query that becomes ambiguous when the page renders another branch selector (including selectors inside InventoryOperations).

No production component behavior or Supabase schema was changed.
