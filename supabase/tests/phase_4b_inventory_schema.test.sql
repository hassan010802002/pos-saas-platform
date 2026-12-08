do $$
declare
  v_missing_tables text[];
  v_missing_columns text[];
  v_missing_functions text[];
  v_bad_policies text[];
begin
  select array_agg(expected.table_name)
    into v_missing_tables
  from (values
    ('inventory_stock_transfers'),
    ('inventory_count_sessions'),
    ('inventory_count_lines'),
    ('inventory_adjustment_requests'),
    ('inventory_audit_events')
  ) as expected(table_name)
  where to_regclass('public.' || expected.table_name) is null;

  if coalesce(cardinality(v_missing_tables), 0) > 0 then
    raise exception 'Missing Phase 4B tables: %', array_to_string(v_missing_tables, ', ');
  end if;

  select array_agg(expected.column_name)
    into v_missing_columns
  from (values
    ('inventory_stock_movements.transfer_id'),
    ('inventory_stock_movements.count_session_id'),
    ('inventory_count_lines.snapshot_last_movement_at'),
    ('inventory_count_lines.counted_quantity'),
    ('inventory_stock_transfers.source_movement_id'),
    ('inventory_stock_transfers.destination_movement_id')
  ) as expected(column_name)
  where to_regclass('public.' || split_part(expected.column_name, '.', 1)) is null
     or not exists (
       select 1 from information_schema.columns c
       where c.table_schema = 'public'
         and c.table_name = split_part(expected.column_name, '.', 1)
         and c.column_name = split_part(expected.column_name, '.', 2)
     );

  if coalesce(cardinality(v_missing_columns), 0) > 0 then
    raise exception 'Missing Phase 4B columns: %', array_to_string(v_missing_columns, ', ');
  end if;

  -- The privileged implementation lives in the `private` schema as a SECURITY
  -- DEFINER function; `public` exposes a thin wrapper with a pinned
  -- search_path. This asserts the security property (the definer body is not
  -- reachable through the Data API and cannot be hijacked via search_path)
  -- rather than requiring the wrapper itself to be SECURITY DEFINER.
  select array_agg(expected.function_name)
    into v_missing_functions
  from (values
    ('create_inventory_stock_transfer'),
    ('request_inventory_adjustment'),
    ('review_inventory_adjustment'),
    ('create_inventory_count_session'),
    ('set_inventory_count_line'),
    ('submit_inventory_count_session'),
    ('review_inventory_count_session')
  ) as expected(function_name)
  where not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = expected.function_name
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'
  ) or not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = expected.function_name
      and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'
  );

  if coalesce(cardinality(v_missing_functions), 0) > 0 then
    raise exception 'Missing or insecure Phase 4B RPCs: %', array_to_string(v_missing_functions, ', ');
  end if;

  select array_agg(expected.table_name)
    into v_bad_policies
  from (values
    ('inventory_stock_transfers'),
    ('inventory_count_sessions'),
    ('inventory_count_lines'),
    ('inventory_adjustment_requests'),
    ('inventory_audit_events')
  ) as expected(table_name)
  where not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = expected.table_name and c.relrowsecurity
  ) or not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public' and p.tablename = expected.table_name
      and p.cmd = 'SELECT' and 'authenticated' = any (p.roles)
  );

  if coalesce(cardinality(v_bad_policies), 0) > 0 then
    raise exception 'RLS is disabled or SELECT policy is missing for: %', array_to_string(v_bad_policies, ', ');
  end if;

  if has_table_privilege('anon', 'public.inventory_stock_transfers', 'SELECT')
     or has_table_privilege('anon', 'public.inventory_count_sessions', 'SELECT')
     or has_table_privilege('authenticated', 'public.inventory_stock_transfers', 'INSERT')
     or has_table_privilege('authenticated', 'public.inventory_count_sessions', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_count_lines', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_audit_events', 'UPDATE')
     or has_table_privilege('authenticated', 'public.inventory_audit_events', 'DELETE') then
    raise exception 'Phase 4B table grants are broader than the read/RPC-only policy';
  end if;

  if has_function_privilege('anon', 'public.create_inventory_stock_transfer(uuid,uuid,uuid,public.business_vertical,uuid,uuid,numeric,uuid,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.create_inventory_stock_transfer(uuid,uuid,uuid,public.business_vertical,uuid,uuid,numeric,uuid,text)', 'EXECUTE') then
    raise exception 'Transfer RPC must be executable only by authenticated users';
  end if;

  if not exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'public.inventory_stock_movements'::regclass
      and t.tgname = 'inventory_stock_movements_guard_phase4b'
      and not t.tgisinternal
  ) or not exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'public.inventory_audit_events'::regclass
      and t.tgname = 'inventory_audit_events_immutable'
      and not t.tgisinternal
  ) then
    raise exception 'Phase 4B movement guards or audit immutability trigger are missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'apply_inventory_movement_to_balance'
      and position('pg_advisory_xact_lock' in p.prosrc) > 0
      and position('if new.quantity_delta > 0' in lower(p.prosrc)) > 0
  ) then
    raise exception 'Ledger application must serialize stock-scope writers and handle negative movements safely';
  end if;

  raise notice 'Phase 4B inventory schema verification passed';
end;
$$;
