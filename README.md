# StockResponse TypeScript fix

Replace `apps/web/src/features/inventory/inventory-page.tsx` with the included file.

The `StockResponse` interface now declares `nextCursor`, `hasMore`, and `pageSize`, matching the API response returned by `InventoryService.listStock()` and the infinite query's cursor pagination contract.

No API behavior, database schema, migrations, or GitHub branches were changed.
