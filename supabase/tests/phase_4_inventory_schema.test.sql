do $$
declare
  v_missing text[] := array[]::text[];
  v_rls_disabled text[] := array[]::text[];
  v_bad_policies text[] := array[]::text[];
  v_missing_triggers text[] := array[]::text[];
  v_missing_functions text[] := array[]::text[];
  v_balance_function_source text;
  v_guard_function_source text;
begin
  if to_regclass('public.inventory_stock_movements') is null then
    v_missing := array_append(v_missing, 'inventory_stock_movements');
  end if;
  if to_regclass('public.inventory_stock_balances') is null then
    v_missing := array_append(v_missing, 'inventory_stock_balances');
  end if;

  if cardinality(v_missing) > 0 then
    raise exception 'Missing Phase 4 inventory tables: %', array_to_string(v_missing, ', ');
  end if;

  select array_agg(t.table_name)
    into v_rls_disabled
  from (values ('inventory_stock_movements'), ('inventory_stock_balances')) as t(table_name)
  join pg_class c on c.oid = to_regclass('public.' || t.table_name)
  where not c.relrowsecurity;

  if coalesce(cardinality(v_rls_disabled), 0) > 0 then
    raise exception 'RLS is disabled on: %', array_to_string(v_rls_disabled, ', ');
  end if;

  if has_table_privilege('anon', 'public.inventory_stock_movements', 'SELECT')
     or has_table_privilege('anon', 'public.inventory_stock_movements', 'INSERT')
     or has_table_privilege('anon', 'public.inventory_stock_balances', 'SELECT') then
    raise exception 'The anon role must not access inventory tables';
  end if;

  if not has_table_privilege('authenticated', 'public.inventory_stock_movements', 'SELECT')
     or not has_table_privilege('authenticated', 'public.inventory_stock_movements', 'INSERT')
     or not has_table_privilege('authenticated', 'public.inventory_stock_balances', 'SELECT') then
    raise exception 'Authenticated users must be able to read balances and post movement rows';
  end if;

  if has_table_privilege('authenticated', 'public.inventory_stock_balances', 'INSERT')
     or has_table_privilege('authenticated', 'public.inventory_stock_balances', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_stock_balances', 'DELETE')
     or has_column_privilege('authenticated', 'public.inventory_stock_balances', 'quantity_on_hand', 'UPDATE')
     or has_column_privilege('authenticated', 'public.inventory_stock_balances', 'tenant_id', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.inventory_stock_balances', 'reorder_level', 'UPDATE') then
    raise exception 'Authenticated users may update only the reorder_level column; quantity is ledger-controlled';
  end if;

  if has_table_privilege('authenticated', 'public.inventory_stock_movements', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_stock_movements', 'DELETE') then
    raise exception 'Inventory movement ledger must remain append-only';
  end if;

  select array_agg(expected.policy_name)
    into v_bad_policies
  from (values
    ('inventory_stock_movements', 'inventory_stock_movements_select_branch_member'),
    ('inventory_stock_movements', 'inventory_stock_movements_insert_inventory_manager'),
    ('inventory_stock_balances', 'inventory_stock_balances_select_branch_member'),
    ('inventory_stock_balances', 'inventory_stock_balances_update_reorder_level')
  ) as expected(table_name, policy_name)
  where not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = expected.table_name
      and p.policyname = expected.policy_name
  );

  if coalesce(cardinality(v_bad_policies), 0) > 0 then
    raise exception 'Missing inventory RLS policies: %', array_to_string(v_bad_policies, ', ');
  end if;

  select array_agg(expected.trigger_name)
    into v_missing_triggers
  from (values
    ('inventory_stock_movements', 'inventory_stock_movements_validate_insert'),
    ('inventory_stock_movements', 'inventory_stock_movements_apply_balance'),
    ('inventory_stock_movements', 'inventory_stock_movements_immutable'),
    ('inventory_stock_balances', 'inventory_stock_balances_guard_update')
  ) as expected(table_name, trigger_name)
  where not exists (
    select 1
    from pg_trigger tr
    where tr.tgrelid = to_regclass('public.' || expected.table_name)
      and tr.tgname = expected.trigger_name
      and not tr.tgisinternal
  );

  if coalesce(cardinality(v_missing_triggers), 0) > 0 then
    raise exception 'Missing inventory triggers: %', array_to_string(v_missing_triggers, ', ');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inventory_stock_balances'::regclass
      and conname = 'inventory_stock_balances_scope_unique'
  ) then
    raise exception 'Missing unique stock scope constraint';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inventory_stock_movements'::regclass
      and conname = 'inventory_stock_movements_idempotency_unique'
  ) then
    raise exception 'Missing movement idempotency constraint';
  end if;

  if to_regclass('public.inventory_stock_movements_product_opening_once_idx') is null
     or to_regclass('public.inventory_stock_movements_variant_opening_once_idx') is null then
    raise exception 'Missing one-time product/variant opening balance indexes';
  end if;

  select array_agg(expected.function_name)
    into v_missing_functions
  from (values
    ('apply_inventory_movement_to_balance'),
    ('can_manage_inventory_branch')
  ) as expected(function_name)
  where not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = expected.function_name
      and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'
  );

  if coalesce(cardinality(v_missing_functions), 0) > 0 then
    raise exception 'Inventory authorization/balance functions must be SECURITY DEFINER with an empty search_path: %', array_to_string(v_missing_functions, ', ');
  end if;

  if not has_function_privilege('authenticated', 'private.can_manage_inventory_branch(uuid,uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'private.can_manage_inventory_branch(uuid,uuid)', 'EXECUTE') then
    raise exception 'Inventory branch authorization helper must be executable only by authenticated users';
  end if;

  if has_function_privilege('authenticated', 'private.apply_inventory_movement_to_balance()', 'EXECUTE')
     or has_function_privilege('anon', 'private.apply_inventory_movement_to_balance()', 'EXECUTE') then
    raise exception 'The balance-maintenance trigger function must not be directly executable by client roles';
  end if;

  select p.prosrc into v_balance_function_source
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'apply_inventory_movement_to_balance';

  select p.prosrc into v_guard_function_source
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'guard_inventory_balance_update';

  if v_balance_function_source is null
     or position('app.inventory_ledger_write' in v_balance_function_source) = 0
     or v_guard_function_source is null
     or position('app.inventory_ledger_write' in v_guard_function_source) = 0 then
    raise exception 'The balance trigger must use the private transaction-local ledger write guard';
  end if;

  raise notice 'Phase 4 inventory schema verification passed';
end;
$$;
