# Catalog and inventory scroll/layout correction

- Prevented the application `main` content pane from scrolling while the catalog or inventory workspace is active.
- Made the catalog page use a bounded grid layout so the products/categories panel receives the remaining viewport height.
- Moved product/category list scrolling to the list itself; pagination remains visible below the list.
- Removed the 900px category-list width cap and forced category entries/rows to fill the panel width, eliminating the unused left-side area.
- Applied the same bounded panel/list layout to inventory stock balances and movement history so their lists scroll internally.

Apply the three CSS files at their matching paths. No source/API/database/dependency changes.
