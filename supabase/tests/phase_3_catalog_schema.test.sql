-- Run after migration 20261202170000_phase_3_catalog_foundation.
-- Execute as a trusted database administrator (e.g. Supabase SQL Editor).
-- This checks schema/security wiring; it is not a substitute for JWT-level RLS tests.

do $verification$
declare
  v_rls_count integer;
  v_missing_rls text[];
  v_missing_triggers text[];
  v_missing_indexes text[];
  v_missing_policies text[];
  v_function_signature text :=
    'public.create_catalog_product_with_categories(uuid,public.business_vertical,text,text,text,text,text,boolean,uuid[])';
begin
  select count(*)::integer
    into v_rls_count
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = any(array[
      'catalog_categories', 'catalog_products', 'catalog_product_categories',
      'catalog_product_variants', 'catalog_modifier_groups', 'catalog_modifier_options',
      'catalog_prices', 'catalog_branch_availability'
    ])
    and c.relrowsecurity;

  if v_rls_count <> 8 then
    raise exception 'Expected RLS on all 8 catalog tables; found %', v_rls_count;
  end if;

  select array_agg(required.table_name)
    into v_missing_rls
  from unnest(array[
    'catalog_categories', 'catalog_products', 'catalog_product_categories',
    'catalog_product_variants', 'catalog_modifier_groups', 'catalog_modifier_options',
    'catalog_prices', 'catalog_branch_availability'
  ]) as required(table_name)
  where not coalesce(has_table_privilege('authenticated', format('public.%I', required.table_name), 'SELECT'), false)
     or has_table_privilege('anon', format('public.%I', required.table_name), 'SELECT')
     or has_table_privilege('anon', format('public.%I', required.table_name), 'INSERT')
     or has_table_privilege('anon', format('public.%I', required.table_name), 'UPDATE')
     or has_table_privilege('anon', format('public.%I', required.table_name), 'DELETE')
     or has_table_privilege('authenticated', format('public.%I', required.table_name), 'DELETE');

  if v_missing_rls is not null then
    raise exception 'Catalog table grants are incorrect for: %', array_to_string(v_missing_rls, ', ');
  end if;

  if has_table_privilege('authenticated', 'public.catalog_product_categories', 'UPDATE') then
    raise exception 'Product/category links must be changed only through approved commands';
  end if;

  -- The DELETE privilege was revoked in 20261206190000; no policy may put it
  -- back. A direct DELETE policy would re-open the write surface that the
  -- approved command is supposed to own exclusively.
  if exists (
    select 1
    from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'catalog_product_categories'
      and p.polcmd = 'd'
  ) then
    raise exception 'Product/category links must not expose a direct DELETE policy';
  end if;

  -- The approved command must remain the single mutation path, implemented as
  -- a private SECURITY DEFINER function behind a pinned-search_path wrapper.
  if not exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'update_catalog_product_with_categories'
      and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'
  ) or not exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'update_catalog_product_with_categories'
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'
  ) then
    raise exception 'The approved product/category command must be a private definer behind a public wrapper';
  end if;

  if not has_table_privilege('authenticated', 'public.catalog_product_categories', 'INSERT') then
    raise exception 'Authenticated role cannot create product/category links';
  end if;

  select array_agg(required.table_name)
    into v_missing_policies
  from unnest(array[
    'catalog_categories', 'catalog_products', 'catalog_product_categories',
    'catalog_product_variants', 'catalog_modifier_groups', 'catalog_modifier_options',
    'catalog_prices', 'catalog_branch_availability'
  ]) as required(table_name)
  where not exists (
    select 1
    from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = required.table_name
  );

  if v_missing_policies is not null then
    raise exception 'Catalog tables have no RLS policies: %', array_to_string(v_missing_policies, ', ');
  end if;

  if not has_table_privilege('authenticated', 'public.catalog_categories', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_categories', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_products', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_products', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_product_variants', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_product_variants', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_modifier_groups', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_modifier_groups', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_modifier_options', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_modifier_options', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_prices', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_prices', 'UPDATE')
     or not has_table_privilege('authenticated', 'public.catalog_branch_availability', 'INSERT')
     or not has_table_privilege('authenticated', 'public.catalog_branch_availability', 'UPDATE') then
    raise exception 'Authenticated catalog write grants are incomplete';
  end if;

  if not has_function_privilege('authenticated', v_function_signature, 'EXECUTE') then
    raise exception 'Authenticated role cannot execute catalog creation RPC';
  end if;

  if has_function_privilege('anon', v_function_signature, 'EXECUTE') then
    raise exception 'Anonymous/public execution is unexpectedly enabled for catalog creation RPC';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_trgm' and n.nspname = 'extensions'
  ) then
    raise exception 'pg_trgm is not installed in the extensions schema';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'btree_gist' and n.nspname = 'extensions'
  ) then
    raise exception 'btree_gist is not installed in the extensions schema';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'catalog_prices'
      and c.conname = 'catalog_prices_no_overlapping_active_periods'
      and c.contype = 'x'
  ) then
    raise exception 'Active catalog prices are not protected from overlapping effective windows';
  end if;

  select array_agg(expected.trigger_name)
    into v_missing_triggers
  from unnest(array[
    'catalog_categories_prevent_cycle',
    'catalog_categories_prevent_archiving_parent',
    'catalog_categories_tenant_immutable',
    'catalog_products_tenant_immutable',
    'catalog_product_categories_tenant_immutable',
    'catalog_product_variants_tenant_immutable',
    'catalog_modifier_groups_tenant_immutable',
    'catalog_modifier_options_tenant_immutable',
    'catalog_prices_tenant_immutable',
    'catalog_branch_availability_tenant_immutable',
    'catalog_products_identifier_uniqueness',
    'catalog_product_variants_identifier_uniqueness',
    'catalog_products_set_updated_at',
    'catalog_categories_set_updated_at',
    'catalog_product_variants_set_updated_at',
    'catalog_modifier_groups_set_updated_at',
    'catalog_modifier_options_set_updated_at',
    'catalog_prices_set_updated_at',
    'catalog_branch_availability_set_updated_at'
  ]) as expected(trigger_name)
  where not exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and t.tgname = expected.trigger_name
      and not t.tgisinternal
  );

  if v_missing_triggers is not null then
    raise exception 'Expected catalog triggers are missing: %', array_to_string(v_missing_triggers, ', ');
  end if;

  select array_agg(expected.index_name)
    into v_missing_indexes
  from unnest(array[
    'catalog_categories_parent_fk_idx',
    'catalog_product_categories_product_fk_idx',
    'catalog_product_categories_category_fk_idx',
    'catalog_product_variants_product_fk_idx',
    'catalog_modifier_groups_product_fk_idx',
    'catalog_modifier_options_group_fk_idx',
    'catalog_prices_branch_fk_idx',
    'catalog_prices_product_fk_idx',
    'catalog_prices_variant_fk_idx',
    'catalog_branch_availability_branch_fk_idx',
    'catalog_branch_availability_product_fk_idx',
    'catalog_branch_availability_variant_fk_idx'
  ]) as expected(index_name)
  where not exists (
    select 1 from pg_catalog.pg_indexes i
    where i.schemaname = 'public' and i.indexname = expected.index_name
  );

  if v_missing_indexes is not null then
    raise exception 'Foreign-key support indexes are missing: %', array_to_string(v_missing_indexes, ', ');
  end if;

  raise notice 'Phase 3 catalog schema verification passed: RLS, least-privilege grants, RPC exposure, FK indexes, and tenant-immutability triggers.';
end;
$verification$;
