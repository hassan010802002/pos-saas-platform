begin;

-- ---------------------------------------------------------------------------
-- Correct stock listing: row-level pagination with a database-side low-stock
-- filter.
--
-- The previous implementation paged over `catalog_products` and then expanded
-- each product into one row per active variant. That produced two defects:
--
--   1. `pageSize` was a product count, not a row count, so a page could
--      return several hundred rows for a handful of products.
--   2. The `lowStockOnly` filter was applied *after* pagination, so a
--      low-stock page could legitimately be empty while `hasMore` was true
--      and the cursor pointed past rows the caller would never see.
--
-- Both are corrected here by making the database produce the paged, filtered
-- row set. The unit of pagination is the stock scope - one row per product,
-- or per active variant of a product - exactly what the caller sees.
--
-- The same scope-binding rules as the Phase 4B inventory RPCs apply: the
-- privileged body lives in `private` as SECURITY DEFINER with a pinned
-- search_path, and `public` exposes a thin wrapper.
-- ---------------------------------------------------------------------------

create or replace function private.list_inventory_stock_scopes(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_vertical public.business_vertical,
  p_product_id uuid default null,
  p_search text default null,
  p_low_stock_only boolean default false,
  p_limit integer default 50,
  p_cursor_key text default null
)
returns table (
  scope_key text,
  balance_id uuid,
  product_id uuid,
  variant_id uuid,
  product_name text,
  product_sku text,
  product_barcode text,
  variant_name text,
  variant_sku text,
  variant_barcode text,
  unit_code text,
  quantity_on_hand numeric,
  reorder_level numeric,
  last_movement_at timestamptz,
  low_stock boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- SECURITY DEFINER bypasses RLS, so branch access is authorized explicitly.
  if not private.can_access_branch(p_tenant_id, p_branch_id) then
    raise exception using errcode = '42501', message = 'Branch access denied';
  end if;

  return query
  with scoped as (
    select
      p.id as product_id,
      p.tenant_id as tenant_id,
      p.vertical as vertical,
      p.name as product_name,
      p.sku as product_sku,
      p.barcode as product_barcode,
      p.unit_code as unit_code,
      v.id as variant_id,
      v.name as variant_name,
      v.sku as variant_sku,
      v.barcode as variant_barcode
    from public.catalog_products p
    left join public.catalog_product_variants v
      on v.product_id = p.id
     and v.tenant_id = p.tenant_id
     and v.is_active = true
    where p.tenant_id = p_tenant_id
      and p.vertical = p_vertical
      and p.track_inventory = true
      and p.is_active = true
      and (p_product_id is null or p.id = p_product_id)
      and (
        p_search is null
        or btrim(p_search) = ''
        or p.name ilike '%' || p_search || '%'
      )
  ),
  resolved as (
    select
      s.product_id::text || '|' || coalesce(s.variant_id::text, '') as scope_key,
      b.id as balance_id,
      s.product_id as product_id,
      s.variant_id as variant_id,
      s.product_name as product_name,
      s.product_sku as product_sku,
      s.product_barcode as product_barcode,
      s.variant_name as variant_name,
      s.variant_sku as variant_sku,
      s.variant_barcode as variant_barcode,
      s.unit_code as unit_code,
      coalesce(b.quantity_on_hand, 0) as quantity_on_hand,
      coalesce(b.reorder_level, 0) as reorder_level,
      b.last_movement_at as last_movement_at,
      (
        coalesce(b.reorder_level, 0) > 0
        and coalesce(b.quantity_on_hand, 0) <= coalesce(b.reorder_level, 0)
      ) as low_stock
    from scoped s
    left join public.inventory_stock_balances b
      on b.product_id = s.product_id
     and b.tenant_id = s.tenant_id
     and b.branch_id = p_branch_id
     and b.vertical = s.vertical
     and b.variant_id is not distinct from s.variant_id
  )
  select
    r.scope_key,
    r.balance_id,
    r.product_id,
    r.variant_id,
    r.product_name,
    r.product_sku,
    r.product_barcode,
    r.variant_name,
    r.variant_sku,
    r.variant_barcode,
    r.unit_code,
    r.quantity_on_hand,
    r.reorder_level,
    r.last_movement_at,
    r.low_stock
  from resolved r
  where (not p_low_stock_only or r.low_stock)
    and (p_cursor_key is null or r.scope_key > p_cursor_key)
  order by r.scope_key
  limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;

revoke all on function private.list_inventory_stock_scopes(
  uuid, uuid, public.business_vertical, uuid, text, boolean, integer, text
) from public, anon;

grant execute on function private.list_inventory_stock_scopes(
  uuid, uuid, public.business_vertical, uuid, text, boolean, integer, text
) to authenticated, service_role;

create or replace function public.list_inventory_stock_scopes(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_vertical public.business_vertical,
  p_product_id uuid default null,
  p_search text default null,
  p_low_stock_only boolean default false,
  p_limit integer default 50,
  p_cursor_key text default null
)
returns table (
  scope_key text,
  balance_id uuid,
  product_id uuid,
  variant_id uuid,
  product_name text,
  product_sku text,
  product_barcode text,
  variant_name text,
  variant_sku text,
  variant_barcode text,
  unit_code text,
  quantity_on_hand numeric,
  reorder_level numeric,
  last_movement_at timestamptz,
  low_stock boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.list_inventory_stock_scopes(
    $1, $2, $3, $4, $5, $6, $7, $8
  );
$$;

revoke all on function public.list_inventory_stock_scopes(
  uuid, uuid, public.business_vertical, uuid, text, boolean, integer, text
) from public, anon;

grant execute on function public.list_inventory_stock_scopes(
  uuid, uuid, public.business_vertical, uuid, text, boolean, integer, text
) to authenticated, service_role;

comment on function public.list_inventory_stock_scopes(
  uuid, uuid, public.business_vertical, uuid, text, boolean, integer, text
) is 'Lists branch stock scopes with database-side low-stock filtering and keyset pagination. The cursor is the scope_key of the last row of the previous page.';

commit;
