begin;

-- Allow an authorized catalog manager to replace all category links for a product
-- in one caller-scoped transaction. RLS remains the authorization boundary.
create policy catalog_product_categories_delete_manager
  on public.catalog_product_categories for delete to authenticated
  using (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

grant delete on public.catalog_product_categories to authenticated;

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
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_product public.catalog_products;
  v_category_count integer;
begin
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
          select 1
          from public.catalog_product_categories existing_link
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

revoke all on function public.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) from public, anon, authenticated;

grant execute on function public.update_catalog_product_with_categories(
  uuid, uuid, public.business_vertical, text, text, text, text, text, boolean, boolean, uuid[]
) to authenticated;

commit;
