
create or replace function private.apply_inventory_movement_to_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quantity numeric(18, 3);
  v_previous_ledger_write text := pg_catalog.current_setting('app.inventory_ledger_write', true);
begin
  -- Allow only this private ledger trigger to maintain on-hand quantities.
  perform pg_catalog.set_config('app.inventory_ledger_write', 'on', true);

  if new.quantity_delta > 0 then
    -- Positive movements can safely create a balance row when one does not exist.
    insert into public.inventory_stock_balances as current_balance (
      tenant_id,
      branch_id,
      vertical,
      product_id,
      variant_id,
      quantity_on_hand,
      last_movement_at,
      created_at,
      updated_at
    )
    values (
      new.tenant_id,
      new.branch_id,
      new.vertical,
      new.product_id,
      new.variant_id,
      new.quantity_delta,
      new.created_at,
      new.created_at,
      new.created_at
    )
    on conflict on constraint inventory_stock_balances_scope_unique
    do update set
      quantity_on_hand = current_balance.quantity_on_hand + excluded.quantity_on_hand,
      last_movement_at = excluded.last_movement_at,
      updated_at = pg_catalog.now()
    returning quantity_on_hand into v_quantity;
  else
    -- Negative movements must UPDATE an existing row. Inserting the negative
    -- delta first would violate the balance CHECK constraint before ON CONFLICT
    -- can apply it to the existing positive balance.
    update public.inventory_stock_balances as current_balance
    set
      quantity_on_hand = current_balance.quantity_on_hand + new.quantity_delta,
      last_movement_at = new.created_at,
      updated_at = pg_catalog.now()
    where current_balance.tenant_id = new.tenant_id
      and current_balance.branch_id = new.branch_id
      and current_balance.vertical = new.vertical
      and current_balance.product_id = new.product_id
      and current_balance.variant_id is not distinct from new.variant_id
      and current_balance.quantity_on_hand + new.quantity_delta >= 0
    returning quantity_on_hand into v_quantity;
  end if;

  if not found then
    raise exception 'Insufficient stock for this operation'
      using errcode = '23514';
  end if;

  perform pg_catalog.set_config(
    'app.inventory_ledger_write',
    coalesce(v_previous_ledger_write, ''),
    true
  );

  return new;
end;
$$;
;
