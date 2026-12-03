begin;

-- Phase 4B: audited transfers, approval-controlled adjustments, and cycle counts.
-- All quantities are posted through the existing append-only stock ledger.

create table if not exists public.inventory_stock_transfers (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  vertical public.business_vertical not null,
  from_branch_id uuid not null,
  to_branch_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  quantity numeric(18,3) not null,
  idempotency_key uuid not null,
  notes text,
  source_movement_id uuid,
  destination_movement_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint inventory_stock_transfers_branches_differ check (from_branch_id <> to_branch_id),
  constraint inventory_stock_transfers_quantity_check check (
    quantity > 0 and quantity <= 1000000000 and quantity <> 'NaN'::numeric
  ),
  constraint inventory_stock_transfers_notes_check check (notes is null or char_length(notes) <= 500),
  constraint inventory_stock_transfers_idempotency_unique unique (tenant_id, idempotency_key),
  constraint inventory_stock_transfers_source_branch_scope_fk
    foreign key (from_branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict,
  constraint inventory_stock_transfers_destination_branch_scope_fk
    foreign key (to_branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict,
  constraint inventory_stock_transfers_product_scope_fk
    foreign key (product_id, tenant_id, vertical) references public.catalog_products(id, tenant_id, vertical) on delete restrict,
  constraint inventory_stock_transfers_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id) references public.catalog_product_variants(id, tenant_id, product_id) on delete restrict
);

create index if not exists inventory_stock_transfers_source_created_idx
  on public.inventory_stock_transfers (tenant_id, from_branch_id, created_at desc, id desc);
create index if not exists inventory_stock_transfers_destination_created_idx
  on public.inventory_stock_transfers (tenant_id, to_branch_id, created_at desc, id desc);

create table if not exists public.inventory_count_sessions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  branch_id uuid not null,
  vertical public.business_vertical not null,
  status text not null default 'draft',
  snapshot_at timestamptz not null default now(),
  notes text,
  review_note text,
  idempotency_key uuid not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  submitted_by uuid references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete restrict,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_count_sessions_status_check
    check (status in ('draft', 'submitted', 'rejected', 'reconciled')),
  constraint inventory_count_sessions_notes_check
    check ((notes is null or char_length(notes) <= 500) and (review_note is null or char_length(review_note) <= 500)),
  constraint inventory_count_sessions_idempotency_unique unique (tenant_id, idempotency_key),
  constraint inventory_count_sessions_id_tenant_unique unique (id, tenant_id),
  constraint inventory_count_sessions_branch_scope_fk
    foreign key (branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict
);

create index if not exists inventory_count_sessions_branch_created_idx
  on public.inventory_count_sessions (tenant_id, branch_id, created_at desc, id desc);
create index if not exists inventory_count_sessions_status_idx
  on public.inventory_count_sessions (tenant_id, branch_id, status, created_at desc);

create table if not exists public.inventory_count_lines (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tenant_id uuid not null,
  session_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  snapshot_quantity numeric(18,3) not null default 0,
  snapshot_last_movement_at timestamptz,
  counted_quantity numeric(18,3),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_count_lines_snapshot_check
    check (snapshot_quantity >= 0 and snapshot_quantity <= 1000000000 and snapshot_quantity <> 'NaN'::numeric),
  constraint inventory_count_lines_counted_check
    check (counted_quantity is null or (counted_quantity >= 0 and counted_quantity <= 1000000000 and counted_quantity <> 'NaN'::numeric)),
  constraint inventory_count_lines_notes_check check (notes is null or char_length(notes) <= 500),
  constraint inventory_count_lines_session_scope_fk
    foreign key (session_id, tenant_id) references public.inventory_count_sessions(id, tenant_id) on delete restrict,
  constraint inventory_count_lines_product_scope_fk
    foreign key (product_id, tenant_id) references public.catalog_products(id, tenant_id) on delete restrict,
  constraint inventory_count_lines_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id) references public.catalog_product_variants(id, tenant_id, product_id) on delete restrict,
  constraint inventory_count_lines_scope_unique unique nulls not distinct (session_id, product_id, variant_id)
);

create index if not exists inventory_count_lines_session_idx
  on public.inventory_count_lines (tenant_id, session_id, product_id);

create table if not exists public.inventory_adjustment_requests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  branch_id uuid not null,
  vertical public.business_vertical not null,
  product_id uuid not null,
  variant_id uuid,
  quantity_delta numeric(18,3) not null,
  reason text not null,
  status text not null default 'pending',
  idempotency_key uuid not null,
  requested_by uuid not null references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  review_note text,
  movement_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inventory_adjustment_requests_delta_check
    check (quantity_delta <> 0 and abs(quantity_delta) <= 1000000000 and quantity_delta <> 'NaN'::numeric),
  constraint inventory_adjustment_requests_reason_check check (char_length(btrim(reason)) between 3 and 500),
  constraint inventory_adjustment_requests_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint inventory_adjustment_requests_idempotency_unique unique (tenant_id, idempotency_key),
  constraint inventory_adjustment_requests_branch_scope_fk
    foreign key (branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict,
  constraint inventory_adjustment_requests_product_scope_fk
    foreign key (product_id, tenant_id, vertical) references public.catalog_products(id, tenant_id, vertical) on delete restrict,
  constraint inventory_adjustment_requests_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id) references public.catalog_product_variants(id, tenant_id, product_id) on delete restrict
);

create index if not exists inventory_adjustment_requests_branch_status_idx
  on public.inventory_adjustment_requests (tenant_id, branch_id, status, created_at desc);

create table if not exists public.inventory_audit_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  branch_id uuid not null,
  entity_type text not null,
  entity_id uuid not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  actor_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint inventory_audit_events_entity_type_check
    check (entity_type in ('transfer', 'count_session', 'adjustment_request')),
  constraint inventory_audit_events_action_check check (char_length(action) between 2 and 80),
  constraint inventory_audit_events_metadata_check check (jsonb_typeof(metadata) = 'object'),
  constraint inventory_audit_events_branch_scope_fk
    foreign key (branch_id, tenant_id) references public.branches(id, tenant_id) on delete restrict
);

create index if not exists inventory_audit_events_branch_created_idx
  on public.inventory_audit_events (tenant_id, branch_id, created_at desc, id desc);
create index if not exists inventory_audit_events_entity_idx
  on public.inventory_audit_events (tenant_id, entity_type, entity_id, created_at desc);

alter table public.inventory_stock_movements
  add column if not exists transfer_id uuid,
  add column if not exists count_session_id uuid;

alter table public.inventory_stock_transfers
  add constraint inventory_stock_transfers_source_movement_fk
    foreign key (source_movement_id) references public.inventory_stock_movements(id) on delete restrict,
  add constraint inventory_stock_transfers_destination_movement_fk
    foreign key (destination_movement_id) references public.inventory_stock_movements(id) on delete restrict;

alter table public.inventory_stock_movements
  add constraint inventory_stock_movements_transfer_fk
    foreign key (transfer_id) references public.inventory_stock_transfers(id) on delete restrict,
  add constraint inventory_stock_movements_count_session_fk
    foreign key (count_session_id) references public.inventory_count_sessions(id) on delete restrict;

alter table public.inventory_stock_movements
  drop constraint if exists inventory_stock_movements_type_check,
  drop constraint if exists inventory_stock_movements_sign_check;

alter table public.inventory_stock_movements
  add constraint inventory_stock_movements_type_check check (
    movement_type = any (array[
      'opening_balance', 'receipt', 'return', 'adjustment_in', 'adjustment_out', 'waste',
      'transfer_in', 'transfer_out'
    ]::text[])
  ),
  add constraint inventory_stock_movements_sign_check check (
    ((movement_type = any (array['opening_balance', 'receipt', 'return', 'adjustment_in', 'transfer_in']::text[])) and quantity_delta > 0)
    or ((movement_type = any (array['adjustment_out', 'waste', 'transfer_out']::text[])) and quantity_delta < 0)
  );

create index if not exists inventory_stock_movements_transfer_idx
  on public.inventory_stock_movements (tenant_id, transfer_id) where transfer_id is not null;
create index if not exists inventory_stock_movements_count_session_idx
  on public.inventory_stock_movements (tenant_id, count_session_id) where count_session_id is not null;

create or replace function private.can_approve_inventory_branch(p_tenant_id uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from public.branches b
      where b.id = p_branch_id and b.tenant_id = p_tenant_id and b.is_active = true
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
            tm.role = 'manager'
            and exists (
              select 1 from public.branch_memberships bm
              where bm.membership_id = tm.id
                and bm.tenant_id = p_tenant_id
                and bm.branch_id = p_branch_id
            )
          )
        )
    );
$$;
revoke all on function private.can_approve_inventory_branch(uuid, uuid) from public, anon, authenticated;
grant execute on function private.can_approve_inventory_branch(uuid, uuid) to authenticated;

-- A stable per-scope advisory lock serializes all movement writers, including empty balances.
create or replace function private.inventory_balance_lock_key(
  p_tenant_id uuid, p_branch_id uuid, p_product_id uuid, p_variant_id uuid
)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.hashtextextended(
    p_tenant_id::text || ':' || p_branch_id::text || ':' || p_product_id::text || ':' || coalesce(p_variant_id::text, 'product'),
    0
  );
$$;
revoke all on function private.inventory_balance_lock_key(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- Keep the live 4A negative-movement fix and serialize writers per stock scope.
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
  perform pg_catalog.pg_advisory_xact_lock(
    private.inventory_balance_lock_key(new.tenant_id, new.branch_id, new.product_id, new.variant_id)
  );
  perform pg_catalog.set_config('app.inventory_ledger_write', 'on', true);

  if new.quantity_delta > 0 then
    insert into public.inventory_stock_balances as current_balance (
      tenant_id, branch_id, vertical, product_id, variant_id,
      quantity_on_hand, last_movement_at, created_at, updated_at
    ) values (
      new.tenant_id, new.branch_id, new.vertical, new.product_id, new.variant_id,
      new.quantity_delta, new.created_at, new.created_at, new.created_at
    )
    on conflict on constraint inventory_stock_balances_scope_unique
    do update set
      quantity_on_hand = current_balance.quantity_on_hand + excluded.quantity_on_hand,
      last_movement_at = excluded.last_movement_at,
      updated_at = pg_catalog.now()
    returning quantity_on_hand into v_quantity;
  else
    update public.inventory_stock_balances as current_balance
    set quantity_on_hand = current_balance.quantity_on_hand + new.quantity_delta,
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
    raise exception 'Insufficient stock for this operation' using errcode = '23514';
  end if;
  perform pg_catalog.set_config('app.inventory_ledger_write', coalesce(v_previous_ledger_write, ''), true);
  return new;
end;
$$;

create or replace function private.guard_inventory_phase4b_movement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_transfer public.inventory_stock_transfers%rowtype;
begin
  if new.transfer_id is not null or new.movement_type in ('transfer_in', 'transfer_out') then
    if pg_catalog.current_setting('app.inventory_transfer_write', true) is distinct from 'on'
       or new.transfer_id is null
       or new.movement_type not in ('transfer_in', 'transfer_out') then
      raise exception 'Stock transfers must be posted through the atomic transfer operation'
        using errcode = '42501';
    end if;

    select * into v_transfer
    from public.inventory_stock_transfers t
    where t.id = new.transfer_id and t.tenant_id = new.tenant_id;

    if not found
       or new.vertical is distinct from v_transfer.vertical
       or new.product_id is distinct from v_transfer.product_id
       or new.variant_id is distinct from v_transfer.variant_id
       or abs(new.quantity_delta) is distinct from v_transfer.quantity
       or (new.movement_type = 'transfer_out' and new.branch_id is distinct from v_transfer.from_branch_id)
       or (new.movement_type = 'transfer_in' and new.branch_id is distinct from v_transfer.to_branch_id) then
      raise exception 'Transfer movement does not match its transfer document'
        using errcode = '23514';
    end if;
  end if;

  if new.count_session_id is not null then
    if pg_catalog.current_setting('app.inventory_count_reconcile_write', true) is distinct from 'on'
       or new.movement_type not in ('adjustment_in', 'adjustment_out') then
      raise exception 'Count adjustments must be posted by an approved count session'
        using errcode = '42501';
    end if;
  elsif new.movement_type in ('adjustment_in', 'adjustment_out')
    and pg_catalog.current_setting('app.inventory_adjustment_approval_write', true) is distinct from 'on' then
    raise exception 'Manual stock adjustments require an approved adjustment request'
      using errcode = '42501';
  end if;

  return new;
end;
$$;
revoke all on function private.guard_inventory_phase4b_movement() from public, anon, authenticated;

create trigger inventory_stock_movements_guard_phase4b
  before insert on public.inventory_stock_movements
  for each row execute function private.guard_inventory_phase4b_movement();

create or replace function private.reject_inventory_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Inventory audit events are append-only'
    using errcode = '55000';
  return old;
end;
$$;
revoke all on function private.reject_inventory_audit_mutation() from public, anon, authenticated;
create trigger inventory_audit_events_immutable
  before update or delete on public.inventory_audit_events
  for each row execute function private.reject_inventory_audit_mutation();

alter table public.inventory_stock_transfers enable row level security;
alter table public.inventory_count_sessions enable row level security;
alter table public.inventory_count_lines enable row level security;
alter table public.inventory_adjustment_requests enable row level security;
alter table public.inventory_audit_events enable row level security;

create policy inventory_stock_transfers_select_branch_member
  on public.inventory_stock_transfers for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
    and (private.can_access_branch(tenant_id, from_branch_id) or private.can_access_branch(tenant_id, to_branch_id))
  );

create policy inventory_count_sessions_select_branch_member
  on public.inventory_count_sessions for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create policy inventory_count_lines_select_branch_member
  on public.inventory_count_lines for select to authenticated
  using (
    exists (
      select 1 from public.inventory_count_sessions s
      where s.id = public.inventory_count_lines.session_id and s.tenant_id = public.inventory_count_lines.tenant_id
        and private.has_active_tenant_membership(s.tenant_id)
        and private.can_access_branch(s.tenant_id, s.branch_id)
    )
  );

create policy inventory_adjustment_requests_select_branch_member
  on public.inventory_adjustment_requests for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );

create policy inventory_audit_events_select_branch_member
  on public.inventory_audit_events for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
  );

revoke all on table public.inventory_stock_transfers,
  public.inventory_count_sessions,
  public.inventory_count_lines,
  public.inventory_adjustment_requests,
  public.inventory_audit_events from anon, authenticated;

grant select on table public.inventory_stock_transfers,
  public.inventory_count_sessions,
  public.inventory_count_lines,
  public.inventory_adjustment_requests,
  public.inventory_audit_events to authenticated;

revoke insert, update, delete on table public.inventory_stock_movements from authenticated;
grant select, insert on table public.inventory_stock_movements to authenticated;

-- Creates a transfer document and its two ledger rows in one database transaction.
create or replace function public.create_inventory_stock_transfer(
  p_tenant_id uuid,
  p_from_branch_id uuid,
  p_to_branch_id uuid,
  p_vertical public.business_vertical,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_idempotency_key uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transfer public.inventory_stock_transfers%rowtype;
  v_product_active boolean;
  v_track_inventory boolean;
  v_variant_active boolean;
  v_out_movement_id uuid;
  v_in_movement_id uuid;
  v_actor uuid := (select auth.uid());
  v_previous_write text := pg_catalog.current_setting('app.inventory_transfer_write', true);
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_from_branch_id = p_to_branch_id then raise exception 'Source and destination branches must differ' using errcode = '22023'; end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000000000 or p_quantity <> pg_catalog.round(p_quantity, 3) then
    raise exception 'Transfer quantity must be positive with at most three decimal places' using errcode = '22023';
  end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required' using errcode = '22023'; end if;
  if p_notes is not null and pg_catalog.char_length(p_notes) > 500 then raise exception 'Notes are too long' using errcode = '22023'; end if;

  select * into v_transfer
  from public.inventory_stock_transfers t
  where t.tenant_id = p_tenant_id and t.idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_transfer.from_branch_id is distinct from p_from_branch_id
      or v_transfer.to_branch_id is distinct from p_to_branch_id
      or v_transfer.vertical is distinct from p_vertical
      or v_transfer.product_id is distinct from p_product_id
      or v_transfer.variant_id is distinct from p_variant_id
      or v_transfer.quantity is distinct from p_quantity
      or v_transfer.notes is distinct from p_notes then
      raise exception 'Idempotency key was already used with a different transfer payload' using errcode = '23505';
    end if;
    return pg_catalog.to_jsonb(v_transfer) || pg_catalog.jsonb_build_object('replayed', true);
  end if;

  if not private.can_manage_inventory_branch(p_tenant_id, p_from_branch_id)
    or not private.can_manage_inventory_branch(p_tenant_id, p_to_branch_id)
    or not private.tenant_supports_vertical(p_tenant_id, p_vertical) then
    raise exception 'You cannot transfer inventory between these branches' using errcode = '42501';
  end if;

  select p.is_active, p.track_inventory into v_product_active, v_track_inventory
  from public.catalog_products p
  where p.id = p_product_id and p.tenant_id = p_tenant_id and p.vertical = p_vertical;
  if not found or v_product_active is distinct from true or v_track_inventory is distinct from true then
    raise exception 'Product is not active or inventory tracked' using errcode = '23514';
  end if;
  if p_variant_id is not null then
    select v.is_active into v_variant_active from public.catalog_product_variants v
    where v.id = p_variant_id and v.tenant_id = p_tenant_id and v.product_id = p_product_id;
    if not found or v_variant_active is distinct from true then
      raise exception 'Selected variant is unavailable' using errcode = '23514';
    end if;
  elsif exists (
    select 1 from public.catalog_product_variants v
    where v.tenant_id = p_tenant_id and v.product_id = p_product_id and v.is_active = true
  ) then
    raise exception 'Select a product variant before transferring stock for this product' using errcode = '23514';
  end if;

  insert into public.inventory_stock_transfers (
    tenant_id, vertical, from_branch_id, to_branch_id, product_id, variant_id,
    quantity, idempotency_key, notes, created_by
  ) values (
    p_tenant_id, p_vertical, p_from_branch_id, p_to_branch_id, p_product_id, p_variant_id,
    p_quantity, p_idempotency_key, nullif(pg_catalog.btrim(p_notes), ''), v_actor
  ) returning * into v_transfer;

  perform pg_catalog.pg_advisory_xact_lock(lock_key)
  from (
    select private.inventory_balance_lock_key(p_tenant_id, p_from_branch_id, p_product_id, p_variant_id) as lock_key
    union
    select private.inventory_balance_lock_key(p_tenant_id, p_to_branch_id, p_product_id, p_variant_id) as lock_key
  ) locks
  order by lock_key;
  perform pg_catalog.set_config('app.inventory_transfer_write', 'on', true);

  insert into public.inventory_stock_movements (
    tenant_id, branch_id, vertical, product_id, variant_id,
    movement_type, quantity_delta, idempotency_key, notes, transfer_id
  ) values (
    p_tenant_id, p_from_branch_id, p_vertical, p_product_id, p_variant_id,
    'transfer_out', -p_quantity, pg_catalog.gen_random_uuid(), p_notes, v_transfer.id
  ) returning id into v_out_movement_id;

  insert into public.inventory_stock_movements (
    tenant_id, branch_id, vertical, product_id, variant_id,
    movement_type, quantity_delta, idempotency_key, notes, transfer_id
  ) values (
    p_tenant_id, p_to_branch_id, p_vertical, p_product_id, p_variant_id,
    'transfer_in', p_quantity, pg_catalog.gen_random_uuid(), p_notes, v_transfer.id
  ) returning id into v_in_movement_id;

  perform pg_catalog.set_config('app.inventory_transfer_write', coalesce(v_previous_write, ''), true);

  update public.inventory_stock_transfers
  set source_movement_id = v_out_movement_id, destination_movement_id = v_in_movement_id
  where id = v_transfer.id returning * into v_transfer;

  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values
    (p_tenant_id, p_from_branch_id, 'transfer', v_transfer.id, 'transfer_sent',
      pg_catalog.jsonb_build_object('to_branch_id', p_to_branch_id, 'quantity', p_quantity, 'product_id', p_product_id), v_actor),
    (p_tenant_id, p_to_branch_id, 'transfer', v_transfer.id, 'transfer_received',
      pg_catalog.jsonb_build_object('from_branch_id', p_from_branch_id, 'quantity', p_quantity, 'product_id', p_product_id), v_actor);

  return pg_catalog.to_jsonb(v_transfer) || pg_catalog.jsonb_build_object('replayed', false);
end;
$$;

-- Manual adjustments are requests until a different authorized user approves them.
create or replace function public.request_inventory_adjustment(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_vertical public.business_vertical,
  p_product_id uuid,
  p_variant_id uuid,
  p_quantity_delta numeric,
  p_reason text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.inventory_adjustment_requests%rowtype;
  v_track_inventory boolean;
  v_product_active boolean;
  v_variant_active boolean;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_quantity_delta is null or p_quantity_delta = 0 or pg_catalog.abs(p_quantity_delta) > 1000000000
    or p_quantity_delta <> pg_catalog.round(p_quantity_delta, 3) then
    raise exception 'Adjustment quantity must be non-zero with at most three decimal places' using errcode = '22023';
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) < 3 or pg_catalog.char_length(p_reason) > 500 then
    raise exception 'A reason between 3 and 500 characters is required' using errcode = '22023';
  end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required' using errcode = '22023'; end if;
  select * into v_request from public.inventory_adjustment_requests r
  where r.tenant_id = p_tenant_id and r.idempotency_key = p_idempotency_key for update;
  if found then
    if v_request.branch_id is distinct from p_branch_id or v_request.vertical is distinct from p_vertical
      or v_request.product_id is distinct from p_product_id or v_request.variant_id is distinct from p_variant_id
      or v_request.quantity_delta is distinct from p_quantity_delta or v_request.reason is distinct from pg_catalog.btrim(p_reason) then
      raise exception 'Idempotency key was already used with a different adjustment request' using errcode = '23505';
    end if;
    return pg_catalog.to_jsonb(v_request) || pg_catalog.jsonb_build_object('replayed', true);
  end if;
  if not private.can_manage_inventory_branch(p_tenant_id, p_branch_id)
    or not private.tenant_supports_vertical(p_tenant_id, p_vertical) then
    raise exception 'You cannot request an adjustment for this branch' using errcode = '42501';
  end if;
  select p.track_inventory, p.is_active into v_track_inventory, v_product_active
  from public.catalog_products p where p.id = p_product_id and p.tenant_id = p_tenant_id and p.vertical = p_vertical;
  if not found or v_track_inventory is distinct from true or v_product_active is distinct from true then
    raise exception 'Product is not active or inventory tracked' using errcode = '23514';
  end if;
  if p_variant_id is not null then
    select v.is_active into v_variant_active from public.catalog_product_variants v
    where v.id = p_variant_id and v.tenant_id = p_tenant_id and v.product_id = p_product_id;
    if not found or v_variant_active is distinct from true then raise exception 'Selected variant is unavailable' using errcode = '23514'; end if;
  elsif exists (select 1 from public.catalog_product_variants v where v.tenant_id = p_tenant_id and v.product_id = p_product_id and v.is_active) then
    raise exception 'Select a product variant before requesting an adjustment' using errcode = '23514';
  end if;

  insert into public.inventory_adjustment_requests (
    tenant_id, branch_id, vertical, product_id, variant_id, quantity_delta,
    reason, idempotency_key, requested_by
  ) values (
    p_tenant_id, p_branch_id, p_vertical, p_product_id, p_variant_id, p_quantity_delta,
    pg_catalog.btrim(p_reason), p_idempotency_key, v_actor
  ) returning * into v_request;

  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values (p_tenant_id, p_branch_id, 'adjustment_request', v_request.id, 'adjustment_requested',
    pg_catalog.jsonb_build_object('quantity_delta', p_quantity_delta, 'product_id', p_product_id, 'reason', pg_catalog.btrim(p_reason)), v_actor);
  return pg_catalog.to_jsonb(v_request) || pg_catalog.jsonb_build_object('replayed', false);
end;
$$;

create or replace function public.review_inventory_adjustment(
  p_request_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.inventory_adjustment_requests%rowtype;
  v_movement_id uuid;
  v_actor uuid := (select auth.uid());
  v_previous_write text := pg_catalog.current_setting('app.inventory_adjustment_approval_write', true);
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Decision must be approve or reject' using errcode = '22023'; end if;
  if p_review_note is not null and pg_catalog.char_length(p_review_note) > 500 then raise exception 'Review note is too long' using errcode = '22023'; end if;
  select * into v_request from public.inventory_adjustment_requests r where r.id = p_request_id for update;
  if not found then raise exception 'Adjustment request not found' using errcode = 'P0002'; end if;
  if not private.can_approve_inventory_branch(v_request.tenant_id, v_request.branch_id) then
    raise exception 'Approval requires an owner, admin, or assigned branch manager' using errcode = '42501';
  end if;
  if v_request.requested_by = v_actor then raise exception 'The requester cannot approve their own adjustment' using errcode = '42501'; end if;
  if v_request.status <> 'pending' then
    if (v_request.status = 'approved' and p_decision = 'approve') or (v_request.status = 'rejected' and p_decision = 'reject') then
      return pg_catalog.to_jsonb(v_request) || pg_catalog.jsonb_build_object('replayed', true);
    end if;
    raise exception 'Adjustment request has already been reviewed' using errcode = '23505';
  end if;

  if p_decision = 'approve' then
    perform pg_catalog.set_config('app.inventory_adjustment_approval_write', 'on', true);
    insert into public.inventory_stock_movements (
      tenant_id, branch_id, vertical, product_id, variant_id, movement_type,
      quantity_delta, idempotency_key, notes
    ) values (
      v_request.tenant_id, v_request.branch_id, v_request.vertical, v_request.product_id, v_request.variant_id,
      case when v_request.quantity_delta > 0 then 'adjustment_in' else 'adjustment_out' end,
      v_request.quantity_delta, v_request.id, v_request.reason
    ) returning id into v_movement_id;
    perform pg_catalog.set_config('app.inventory_adjustment_approval_write', coalesce(v_previous_write, ''), true);
  end if;

  update public.inventory_adjustment_requests
  set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      reviewed_by = v_actor, reviewed_at = pg_catalog.now(), review_note = nullif(pg_catalog.btrim(p_review_note), ''),
      movement_id = v_movement_id, updated_at = pg_catalog.now()
  where id = v_request.id returning * into v_request;

  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values (v_request.tenant_id, v_request.branch_id, 'adjustment_request', v_request.id,
    case when p_decision = 'approve' then 'adjustment_approved' else 'adjustment_rejected' end,
    pg_catalog.jsonb_build_object('movement_id', v_movement_id, 'review_note', v_request.review_note), v_actor);
  return pg_catalog.to_jsonb(v_request) || pg_catalog.jsonb_build_object('replayed', false);
end;
$$;

create or replace function public.create_inventory_count_session(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_vertical public.business_vertical,
  p_idempotency_key uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_count_sessions%rowtype;
  v_line_count bigint;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required' using errcode = '22023'; end if;
  if p_notes is not null and pg_catalog.char_length(p_notes) > 500 then raise exception 'Notes are too long' using errcode = '22023'; end if;
  select * into v_session from public.inventory_count_sessions s
  where s.tenant_id = p_tenant_id and s.idempotency_key = p_idempotency_key for update;
  if found then
    if v_session.branch_id is distinct from p_branch_id or v_session.vertical is distinct from p_vertical
      or v_session.notes is distinct from nullif(pg_catalog.btrim(p_notes), '') then
      raise exception 'Idempotency key was already used with a different count session' using errcode = '23505';
    end if;
    select pg_catalog.count(*) into v_line_count from public.inventory_count_lines l where l.session_id = v_session.id;
    return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('line_count', v_line_count, 'replayed', true);
  end if;
  if not private.can_manage_inventory_branch(p_tenant_id, p_branch_id)
    or not private.tenant_supports_vertical(p_tenant_id, p_vertical) then
    raise exception 'You cannot start a count session for this branch' using errcode = '42501';
  end if;

  insert into public.inventory_count_sessions (tenant_id, branch_id, vertical, idempotency_key, notes, created_by)
  values (p_tenant_id, p_branch_id, p_vertical, p_idempotency_key, nullif(pg_catalog.btrim(p_notes), ''), v_actor)
  returning * into v_session;

  insert into public.inventory_count_lines (tenant_id, session_id, product_id, variant_id, snapshot_quantity, snapshot_last_movement_at)
  select p_tenant_id, v_session.id, p.id, null, coalesce(b.quantity_on_hand, 0), b.last_movement_at
  from public.catalog_products p
  left join public.inventory_stock_balances b
    on b.tenant_id = p_tenant_id and b.branch_id = p_branch_id and b.vertical = p_vertical
    and b.product_id = p.id and b.variant_id is null
  where p.tenant_id = p_tenant_id and p.vertical = p_vertical and p.is_active and p.track_inventory
    and not exists (
      select 1 from public.catalog_product_variants v
      where v.tenant_id = p_tenant_id and v.product_id = p.id and v.is_active
    )
  union all
  select p_tenant_id, v_session.id, p.id, v.id, coalesce(b.quantity_on_hand, 0), b.last_movement_at
  from public.catalog_products p
  join public.catalog_product_variants v
    on v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active
  left join public.inventory_stock_balances b
    on b.tenant_id = p_tenant_id and b.branch_id = p_branch_id and b.vertical = p_vertical
    and b.product_id = p.id and b.variant_id = v.id
  where p.tenant_id = p_tenant_id and p.vertical = p_vertical and p.is_active and p.track_inventory;

  get diagnostics v_line_count = row_count;
  if v_line_count > 20000 then raise exception 'Count sessions are limited to 20000 tracked product/variant lines' using errcode = '54000'; end if;

  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values (p_tenant_id, p_branch_id, 'count_session', v_session.id, 'count_started',
    pg_catalog.jsonb_build_object('line_count', v_line_count, 'snapshot_at', v_session.snapshot_at), v_actor);
  return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('line_count', v_line_count, 'replayed', false);
end;
$$;

create or replace function public.set_inventory_count_line(
  p_session_id uuid,
  p_line_id uuid,
  p_counted_quantity numeric,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_count_sessions%rowtype;
  v_line public.inventory_count_lines%rowtype;
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_counted_quantity is null or p_counted_quantity < 0 or p_counted_quantity > 1000000000
    or p_counted_quantity <> pg_catalog.round(p_counted_quantity, 3) then
    raise exception 'Counted quantity must be zero or greater with at most three decimal places' using errcode = '22023';
  end if;
  if p_notes is not null and pg_catalog.char_length(p_notes) > 500 then raise exception 'Notes are too long' using errcode = '22023'; end if;
  select * into v_session from public.inventory_count_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'Count session not found' using errcode = 'P0002'; end if;
  if v_session.created_by <> v_actor or v_session.status not in ('draft', 'rejected')
    or not private.can_manage_inventory_branch(v_session.tenant_id, v_session.branch_id) then
    raise exception 'Only the session creator can edit a draft or rejected count' using errcode = '42501';
  end if;
  if v_session.status = 'rejected' then
    update public.inventory_count_sessions set status = 'draft', submitted_by = null, submitted_at = null,
      reviewed_by = null, reviewed_at = null, review_note = null, updated_at = pg_catalog.now()
    where id = p_session_id returning * into v_session;
  end if;
  update public.inventory_count_lines
  set counted_quantity = p_counted_quantity, notes = nullif(pg_catalog.btrim(p_notes), ''), updated_at = pg_catalog.now()
  where id = p_line_id and session_id = p_session_id and tenant_id = v_session.tenant_id
  returning * into v_line;
  if not found then raise exception 'Count line not found' using errcode = 'P0002'; end if;
  return pg_catalog.to_jsonb(v_line);
end;
$$;

create or replace function public.submit_inventory_count_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_count_sessions%rowtype;
  v_actor uuid := (select auth.uid());
  v_unrecorded bigint;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_session from public.inventory_count_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'Count session not found' using errcode = 'P0002'; end if;
  if v_session.status = 'submitted' then return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', true); end if;
  if v_session.status <> 'draft' or v_session.created_by <> v_actor
    or not private.can_manage_inventory_branch(v_session.tenant_id, v_session.branch_id) then
    raise exception 'Only the creator can submit a draft count session' using errcode = '42501';
  end if;
  select pg_catalog.count(*) into v_unrecorded from public.inventory_count_lines l
  where l.session_id = p_session_id and l.counted_quantity is null;
  if not exists (select 1 from public.inventory_count_lines l where l.session_id = p_session_id) then
    raise exception 'The catalog has no tracked product scopes to count' using errcode = '23514';
  end if;
  if v_unrecorded > 0 then raise exception 'Every count line must have a counted quantity before submission' using errcode = '23514'; end if;
  update public.inventory_count_sessions set status = 'submitted', submitted_by = v_actor,
    submitted_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = p_session_id returning * into v_session;
  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values (v_session.tenant_id, v_session.branch_id, 'count_session', v_session.id, 'count_submitted',
    pg_catalog.jsonb_build_object('line_count', (select pg_catalog.count(*) from public.inventory_count_lines l where l.session_id = p_session_id)), v_actor);
  return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', false);
end;
$$;

create or replace function public.review_inventory_count_session(
  p_session_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.inventory_count_sessions%rowtype;
  v_actor uuid := (select auth.uid());
  v_current_scope_count bigint;
  v_snapshot_scope_count bigint;
  v_stale_count bigint;
  v_previous_write text := pg_catalog.current_setting('app.inventory_count_reconcile_write', true);
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then raise exception 'Decision must be approve or reject' using errcode = '22023'; end if;
  if p_review_note is not null and pg_catalog.char_length(p_review_note) > 500 then raise exception 'Review note is too long' using errcode = '22023'; end if;
  select * into v_session from public.inventory_count_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'Count session not found' using errcode = 'P0002'; end if;
  if not private.can_approve_inventory_branch(v_session.tenant_id, v_session.branch_id) then
    raise exception 'Count approval requires an owner, admin, or assigned branch manager' using errcode = '42501';
  end if;
  if v_session.submitted_by = v_actor then raise exception 'The submitter cannot approve their own count' using errcode = '42501'; end if;
  if v_session.status = 'reconciled' and p_decision = 'approve' then
    return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', true);
  end if;
  if v_session.status = 'rejected' and p_decision = 'reject' then
    return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', true);
  end if;
  if v_session.status <> 'submitted' then raise exception 'Only submitted count sessions can be reviewed' using errcode = '23514'; end if;

  if p_decision = 'reject' then
    update public.inventory_count_sessions set status = 'rejected', reviewed_by = v_actor,
      reviewed_at = pg_catalog.now(), review_note = nullif(pg_catalog.btrim(p_review_note), ''), updated_at = pg_catalog.now()
    where id = p_session_id returning * into v_session;
    insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
    values (v_session.tenant_id, v_session.branch_id, 'count_session', v_session.id, 'count_rejected',
      pg_catalog.jsonb_build_object('review_note', v_session.review_note), v_actor);
    return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', false);
  end if;

  -- Lock every counted scope in a deterministic order so concurrent receipts, transfers,
  -- and waste cannot slip between stale-snapshot validation and reconciliation.
  perform pg_catalog.pg_advisory_xact_lock(lock_key)
  from (
    select distinct private.inventory_balance_lock_key(l.tenant_id, v_session.branch_id, l.product_id, l.variant_id) as lock_key
    from public.inventory_count_lines l
    where l.session_id = p_session_id
  ) locks
  order by lock_key;

  -- A count snapshot is valid only if its catalog scope and stock ledger have not changed.
  select pg_catalog.count(*) into v_snapshot_scope_count from public.inventory_count_lines l where l.session_id = p_session_id;
  select pg_catalog.count(*) into v_current_scope_count
  from (
    select p.id as product_id, null::uuid as variant_id
    from public.catalog_products p
    where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory
      and not exists (select 1 from public.catalog_product_variants v where v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active)
    union all
    select p.id, v.id
    from public.catalog_products p
    join public.catalog_product_variants v on v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active
    where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory
  ) current_scope;
  if v_current_scope_count is distinct from v_snapshot_scope_count
    or exists (
      select 1 from (
        (select l.product_id, l.variant_id from public.inventory_count_lines l where l.session_id = p_session_id)
        except
        (select p.id, null::uuid from public.catalog_products p
         where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory
           and not exists (select 1 from public.catalog_product_variants v where v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active)
         union all
         select p.id, v.id from public.catalog_products p
         join public.catalog_product_variants v on v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active
         where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory)
      ) missing_from_catalog
    )
    or exists (
      select 1 from (
        (select p.id, null::uuid from public.catalog_products p
         where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory
           and not exists (select 1 from public.catalog_product_variants v where v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active)
         union all
         select p.id, v.id from public.catalog_products p
         join public.catalog_product_variants v on v.tenant_id = p.tenant_id and v.product_id = p.id and v.is_active
         where p.tenant_id = v_session.tenant_id and p.vertical = v_session.vertical and p.is_active and p.track_inventory)
        except
        (select l.product_id, l.variant_id from public.inventory_count_lines l where l.session_id = p_session_id)
      ) added_to_catalog
    ) then
    raise exception 'Catalog changed after the count snapshot. Start a new count session.' using errcode = '40001';
  end if;

  select pg_catalog.count(*) into v_stale_count
  from public.inventory_count_lines l
  left join public.inventory_stock_balances b
    on b.tenant_id = l.tenant_id and b.branch_id = v_session.branch_id
    and b.vertical = v_session.vertical and b.product_id = l.product_id
    and b.variant_id is not distinct from l.variant_id
  where l.session_id = p_session_id
    and (coalesce(b.quantity_on_hand, 0) is distinct from l.snapshot_quantity
      or b.last_movement_at is distinct from l.snapshot_last_movement_at);
  if v_stale_count > 0 then
    raise exception 'Stock changed after the count snapshot. Start a new count session before approval.' using errcode = '40001';
  end if;
  if exists (select 1 from public.inventory_count_lines l where l.session_id = p_session_id and l.counted_quantity is null) then
    raise exception 'Every count line must have a counted quantity' using errcode = '23514';
  end if;

  perform pg_catalog.set_config('app.inventory_count_reconcile_write', 'on', true);
  insert into public.inventory_stock_movements (
    tenant_id, branch_id, vertical, product_id, variant_id, movement_type,
    quantity_delta, idempotency_key, notes, count_session_id
  )
  select l.tenant_id, v_session.branch_id, v_session.vertical, l.product_id, l.variant_id,
    case when l.counted_quantity > l.snapshot_quantity then 'adjustment_in' else 'adjustment_out' end,
    l.counted_quantity - l.snapshot_quantity, pg_catalog.gen_random_uuid(),
    coalesce(l.notes, v_session.notes, 'Cycle count reconciliation'), p_session_id
  from public.inventory_count_lines l
  where l.session_id = p_session_id and l.counted_quantity is distinct from l.snapshot_quantity;
  perform pg_catalog.set_config('app.inventory_count_reconcile_write', coalesce(v_previous_write, ''), true);

  update public.inventory_count_sessions set status = 'reconciled', reviewed_by = v_actor,
    reviewed_at = pg_catalog.now(), review_note = nullif(pg_catalog.btrim(p_review_note), ''), updated_at = pg_catalog.now()
  where id = p_session_id returning * into v_session;

  insert into public.inventory_audit_events (tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id)
  values (v_session.tenant_id, v_session.branch_id, 'count_session', v_session.id, 'count_approved',
    pg_catalog.jsonb_build_object('line_count', v_snapshot_scope_count, 'changed_line_count',
      (select pg_catalog.count(*) from public.inventory_count_lines l where l.session_id = p_session_id and l.counted_quantity is distinct from l.snapshot_quantity),
      'review_note', v_session.review_note), v_actor),
    (v_session.tenant_id, v_session.branch_id, 'count_session', v_session.id, 'count_reconciled',
      pg_catalog.jsonb_build_object('reconciled_at', v_session.reviewed_at), v_actor);
  return pg_catalog.to_jsonb(v_session) || pg_catalog.jsonb_build_object('replayed', false);
end;
$$;

-- Every public SECURITY DEFINER RPC is a narrow, authenticated business operation.
revoke all on function public.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) from public, anon;
revoke all on function public.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) from public, anon;
revoke all on function public.review_inventory_adjustment(uuid, text, text) from public, anon;
revoke all on function public.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) from public, anon;
revoke all on function public.set_inventory_count_line(uuid, uuid, numeric, text) from public, anon;
revoke all on function public.submit_inventory_count_session(uuid) from public, anon;
revoke all on function public.review_inventory_count_session(uuid, text, text) from public, anon;

grant execute on function public.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) to authenticated;
grant execute on function public.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) to authenticated;
grant execute on function public.review_inventory_adjustment(uuid, text, text) to authenticated;
grant execute on function public.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) to authenticated;
grant execute on function public.set_inventory_count_line(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.submit_inventory_count_session(uuid) to authenticated;
grant execute on function public.review_inventory_count_session(uuid, text, text) to authenticated;

comment on table public.inventory_stock_transfers is
  'Immutable branch transfer document; both inventory ledger entries are posted atomically through create_inventory_stock_transfer.';
comment on table public.inventory_count_sessions is
  'Frozen stock snapshot and approval-controlled cycle count workflow. Approved counts reconcile through the stock movement ledger.';
comment on table public.inventory_adjustment_requests is
  'Manual stock corrections awaiting approval by another owner, admin, or assigned branch manager.';
comment on table public.inventory_audit_events is
  'Append-only audit trail for transfers, count sessions, and adjustment approvals.';

commit;
