begin;

-- ---------------------------------------------------------------------------
-- Restrict product/category link mutation to the approved command.
--
-- 20261205203000_catalog_product_category_update.sql introduced
-- `update_catalog_product_with_categories` as a SECURITY INVOKER function and,
-- because an invoker needs the privilege itself, also granted
-- `DELETE` on public.catalog_product_categories to `authenticated` and added
-- the matching DELETE policy.
--
-- That made link deletion a *directly reachable* write surface for any
-- catalog manager: they could delete link rows without going through the
-- approved command, bypassing the command's own validation (active-category
-- check, duplicate detection, row locking) and leaving products with no
-- category at all. The Phase 3 schema contract explicitly forbids this:
-- "Product/category links must be changed only through approved commands."
--
-- The fix follows the pattern already used by the Phase 4B inventory RPCs:
-- move the privileged body into the `private` schema as a SECURITY DEFINER
-- function that performs its own explicit authorization, expose a thin
-- SECURITY INVOKER wrapper in `public`, and revoke the direct DELETE grant.
--
-- RLS remains the authorization boundary for every other catalog path; this
-- migration only removes an unnecessary privilege from the authenticated role.
-- ---------------------------------------------------------------------------

create or replace function private.update_catalog_product_with_categories(
  p_tenant_id uuid,
  p_product_id uuid,
  p_vertical public.business_vertical,
  p_name text,
  p_description text,
  p_sku text,
  p_barcode text,
  p_unit_code text,
  p_track_inventory boolean,
  p_is_active boolean,
  p_category_ids uuid[]
)
returns public.catalog_products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.catalog_products;
  v_category_count integer;
begin
  -- SECURITY DEFINER bypasses RLS for the statements below, so the same
  -- authorization the RLS policies applied has to be enforced explicitly.
  if not private.can_manage_catalog(p_tenant_id) then
    raise exception using errcode = '42501', message = 'Not authorized to manage this catalog';
  end if;

  if not private.tenant_supports_vertical(p_tenant_id, p_vertical) then
    raise exception using errcode = '42501', message = 'Vertical is not enabled for this tenant';
  end if;

  if p_category_ids is null or cardinality(p_category_ids) > 100 then
    raise exception using errcode = '22023', message = 'Invalid category selection';
  end if;

  if cardinality(p_category_ids) <> (
    select count(distinct selected.category_id)
    from unnest(p_category_ids) as selected(category_id)
  ) then
    raise exception using errcode = '22023', message = 'Duplicate category selection';
  end if;

  select * into v_product
  from public.catalog_products p
  where p.id = p_product_id
    and p.tenant_id = p_tenant_id
    and p.vertical = p_vertical
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Product not found';
  end if;

  if cardinality(p_category_ids) > 0 then
    select count(*) into v_category_count
    from public.catalog_categories c
    where c.tenant_id = p_tenant_id
      and c.vertical = p_vertical
      and c.id = any(p_category_ids)
      and (
        c.is_active = true
        or exists (
          select 1 from public.catalog_product_categories existing_link
          where existing_link.tenant_id = p_tenant_id
            and existing_link.vertical = p_vertical
            and existing_link.product_id = p_product_id
            and existing_link.category_id = c.id
        )
      );

    if v_category_count <> cardinality(p_category_ids) then
      raise exception using errcode = '22023', message = 'One or more selected categories are unavailable';
    end if;
  end if;

  update public.catalog_products
  set name = p_name,
      description = p_description,
      sku = p_sku,
      barcode = p_barcode,
      unit_code = p_unit_code,
      track_inventory = p_track_inventory,
      is_active = p_is_active
  where id = p_product_id
    and tenant_id = p_tenant_id
    and vertical = p_vertical
  returning * into v_product;

  delete from public.catalog_product_categories
  where tenant_id = p_tenant_id
    and vertical = p_vertical
    and product_id = p_product_id;

  if cardinality(p_category_ids) > 0 then
    insert into public.catalog_product_categories (
      tenant_id, vertical, product_id, category_id
    )
    select p_tenant_id, p_vertical, p_product_id, selected.category_id
    from unnest(p_category_ids) as selected(category_id);
  end if;

  return v_product;
end;
$$;

revoke all on function private.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) from public, anon;

grant execute on function private.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) to authenticated, service_role;

-- Public entry point: a thin wrapper in the same shape as the Phase 4B
-- inventory RPCs, so the privileged implementation never lives in a schema
-- that is exposed through the Data API.
create or replace function public.update_catalog_product_with_categories(
  p_tenant_id uuid,
  p_product_id uuid,
  p_vertical public.business_vertical,
  p_name text,
  p_description text,
  p_sku text,
  p_barcode text,
  p_unit_code text,
  p_track_inventory boolean,
  p_is_active boolean,
  p_category_ids uuid[]
)
returns public.catalog_products
language sql
security invoker
set search_path = ''
as $$
  select private.update_catalog_product_with_categories(
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
  );
$$;

revoke all on function public.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) from public, anon;

grant execute on function public.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) to authenticated, service_role;

-- Remove the direct write surface that the approved command made necessary
-- but that also allowed link deletion outside the approved path.
revoke delete on public.catalog_product_categories from authenticated;
drop policy if exists catalog_product_categories_delete_manager
  on public.catalog_product_categories;

comment on function public.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) is 'Replaces a product''s category links atomically. The only supported way to mutate public.catalog_product_categories; direct DELETE is not granted to authenticated.';

commit;
