begin;

-- Phase 4: append-only inventory ledger and transactionally maintained branch balances.
-- All writes are tenant/branch scoped and use the caller's JWT; no service-role client is involved.

create or replace function private.can_manage_inventory_branch(
  p_tenant_id uuid,
  p_branch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1
      from public.branches b
      where b.id = p_branch_id
        and b.tenant_id = p_tenant_id
        and b.is_active = true
    )
    and exists (
      select 1
      from public.tenant_memberships tm
      join public.tenants t on t.id = tm.tenant_id
      where tm.tenant_id = p_tenant_id
        and tm.user_id = (select auth.uid())
        and tm.status = 'active'
        and t.status in ('trialing', 'active')
        and (
          tm.role in ('owner', 'admin')
          or (
            tm.role in ('manager', 'inventory')
            and exists (
              select 1
              from public.branch_memberships bm
              where bm.membership_id = tm.id
                and bm.tenant_id = p_tenant_id
                and bm.branch_id = p_branch_id
            )
          )
        )
    );
$$;

revoke all on function private.can_manage_inventory_branch(uuid, uuid) from public, anon;
grant execute on function private.can_manage_inventory_branch(uuid, uuid) to authenticated;

create table public.inventory_stock_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  vertical public.business_vertical not null,
  product_id uuid not null,
  variant_id uuid,
  movement_type text not null,
  quantity_delta numeric(18, 3) not null,
  idempotency_key uuid not null,
  notes text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint inventory_stock_movements_type_check
    check (movement_type in (
      'opening_balance', 'receipt', 'return', 'adjustment_in', 'adjustment_out', 'waste'
    )),
  constraint inventory_stock_movements_delta_check
    check (quantity_delta <> 0 and quantity_delta <> 'NaN'::numeric and abs(quantity_delta) <= 1000000000),
  constraint inventory_stock_movements_sign_check
    check (
      (movement_type in ('opening_balance', 'receipt', 'return', 'adjustment_in') and quantity_delta > 0)
      or
      (movement_type in ('adjustment_out', 'waste') and quantity_delta < 0)
    ),
  constraint inventory_stock_movements_notes_length_check
    check (notes is null or char_length(notes) <= 500),
  constraint inventory_stock_movements_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete restrict,
  constraint inventory_stock_movements_branch_scope_fk
    foreign key (branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict,
  constraint inventory_stock_movements_product_scope_fk
    foreign key (product_id, tenant_id, vertical) references public.catalog_products(id, tenant_id, vertical) on delete restrict,
  constraint inventory_stock_movements_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id) references public.catalog_product_variants(id, tenant_id, product_id) on delete restrict,
  constraint inventory_stock_movements_idempotency_unique
    unique (tenant_id, idempotency_key)
);

create table public.inventory_stock_balances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  vertical public.business_vertical not null,
  product_id uuid not null,
  variant_id uuid,
  quantity_on_hand numeric(18, 3) not null default 0,
  reorder_level numeric(18, 3) not null default 0,
  last_movement_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_stock_balances_quantity_check
    check (quantity_on_hand >= 0 and quantity_on_hand <= 1000000000 and quantity_on_hand <> 'NaN'::numeric),
  constraint inventory_stock_balances_reorder_check
    check (reorder_level >= 0 and reorder_level <= 1000000000 and reorder_level <> 'NaN'::numeric),
  constraint inventory_stock_balances_branch_scope_fk
    foreign key (branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict,
  constraint inventory_stock_balances_product_scope_fk
    foreign key (product_id, tenant_id, vertical) references public.catalog_products(id, tenant_id, vertical) on delete restrict,
  constraint inventory_stock_balances_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id) references public.catalog_product_variants(id, tenant_id, product_id) on delete restrict,
  constraint inventory_stock_balances_scope_unique
    unique nulls not distinct (tenant_id, branch_id, product_id, variant_id)
);

create unique index inventory_stock_movements_product_opening_once_idx
  on public.inventory_stock_movements (tenant_id, branch_id, product_id)
  where movement_type = 'opening_balance' and variant_id is null;
create unique index inventory_stock_movements_variant_opening_once_idx
  on public.inventory_stock_movements (tenant_id, branch_id, product_id, variant_id)
  where movement_type = 'opening_balance' and variant_id is not null;
create index catalog_products_inventory_lookup_idx
  on public.catalog_products (tenant_id, vertical, name, id)
  where track_inventory = true and is_active = true;

create index inventory_stock_movements_tenant_branch_created_idx
  on public.inventory_stock_movements (tenant_id, branch_id, created_at desc, id desc);
create index inventory_stock_movements_tenant_product_created_idx
  on public.inventory_stock_movements (tenant_id, product_id, created_at desc);
create index inventory_stock_movements_variant_scope_idx
  on public.inventory_stock_movements (tenant_id, variant_id)
  where variant_id is not null;
create index inventory_stock_balances_branch_vertical_product_idx
  on public.inventory_stock_balances (tenant_id, branch_id, vertical, product_id);
create index inventory_stock_balances_low_stock_idx
  on public.inventory_stock_balances (tenant_id, branch_id, vertical, reorder_level, quantity_on_hand)
  where reorder_level > 0;

alter table public.inventory_stock_movements enable row level security;
alter table public.inventory_stock_balances enable row level security;

revoke all on table public.inventory_stock_movements from public, anon, authenticated;
revoke all on table public.inventory_stock_balances from public, anon, authenticated;
grant select, insert on table public.inventory_stock_movements to authenticated;
grant select on table public.inventory_stock_balances to authenticated;
grant update (reorder_level) on table public.inventory_stock_balances to authenticated;

create policy inventory_stock_movements_select_branch_member
  on public.inventory_stock_movements
  for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create policy inventory_stock_movements_insert_inventory_manager
  on public.inventory_stock_movements
  for insert to authenticated
  with check (
    private.can_manage_inventory_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create policy inventory_stock_balances_select_branch_member
  on public.inventory_stock_balances
  for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create policy inventory_stock_balances_update_reorder_level
  on public.inventory_stock_balances
  for update to authenticated
  using (
    private.can_manage_inventory_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  )
  with check (
    private.can_manage_inventory_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create or replace function private.validate_inventory_movement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_track_inventory boolean;
  v_product_active boolean;
  v_variant_active boolean;
begin
  if (select auth.uid()) is null then
    raise exception 'An authenticated user is required to post inventory movements'
      using errcode = '28000';
  end if;

  select p.track_inventory, p.is_active
    into v_track_inventory, v_product_active
  from public.catalog_products p
  where p.id = new.product_id
    and p.tenant_id = new.tenant_id
    and p.vertical = new.vertical;

  if not found or v_track_inventory is distinct from true or v_product_active is distinct from true then
    raise exception 'Inventory movements require an active, inventory-tracked product'
      using errcode = '23514';
  end if;

  if new.variant_id is not null then
    select v.is_active
      into v_variant_active
    from public.catalog_product_variants v
    where v.id = new.variant_id
      and v.tenant_id = new.tenant_id
      and v.product_id = new.product_id;

    if not found or v_variant_active is distinct from true then
      raise exception 'The selected product variant is unavailable'
        using errcode = '23514';
    end if;
  end if;

  new.created_by := (select auth.uid());
  new.created_at := pg_catalog.now();
  return new;
end;
$$;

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
  -- This transaction-local flag is set only inside this private SECURITY DEFINER trigger
  -- function. The balance guard uses it to distinguish ledger-maintained quantity changes
  -- from direct client attempts to alter on-hand stock.
  perform pg_catalog.set_config('app.inventory_ledger_write', 'on', true);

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
  where current_balance.quantity_on_hand + excluded.quantity_on_hand >= 0
  returning quantity_on_hand into v_quantity;

  if not found then
    raise exception 'Insufficient stock for this operation'
      using errcode = '23514';
  end if;

  perform pg_catalog.set_config('app.inventory_ledger_write', coalesce(v_previous_ledger_write, ''), true);
  return new;
end;
$$;


create or replace function private.guard_inventory_balance_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('app.inventory_ledger_write', true) is distinct from 'on'
    and (
      new.id is distinct from old.id
      or new.tenant_id is distinct from old.tenant_id
      or new.branch_id is distinct from old.branch_id
      or new.vertical is distinct from old.vertical
      or new.product_id is distinct from old.product_id
      or new.variant_id is distinct from old.variant_id
      or new.quantity_on_hand is distinct from old.quantity_on_hand
      or new.last_movement_at is distinct from old.last_movement_at
      or new.created_at is distinct from old.created_at
    ) then
    raise exception 'Inventory quantities and scope can only be changed by posting an inventory movement'
      using errcode = '55000';
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.guard_inventory_balance_update() from public, anon, authenticated;

create or replace function private.reject_inventory_movement_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Inventory movements are immutable. Post a correcting movement instead.'
    using errcode = '55000';
  return old;
end;
$$;

revoke all on function private.validate_inventory_movement() from public, anon, authenticated;
revoke all on function private.apply_inventory_movement_to_balance() from public, anon, authenticated;
revoke all on function private.reject_inventory_movement_mutation() from public, anon, authenticated;

create trigger inventory_stock_movements_validate_insert
  before insert on public.inventory_stock_movements
  for each row execute function private.validate_inventory_movement();

create trigger inventory_stock_movements_apply_balance
  after insert on public.inventory_stock_movements
  for each row execute function private.apply_inventory_movement_to_balance();

create trigger inventory_stock_movements_immutable
  before update or delete on public.inventory_stock_movements
  for each row execute function private.reject_inventory_movement_mutation();

create trigger inventory_stock_balances_guard_update
  before update on public.inventory_stock_balances
  for each row execute function private.guard_inventory_balance_update();

commit;
