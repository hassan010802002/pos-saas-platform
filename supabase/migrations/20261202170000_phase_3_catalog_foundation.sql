-- POS SaaS Platform — Phase 3 shared catalog foundation.
-- Additive migration: preserves the existing tenant, membership, and branch data.
-- Tenant isolation is enforced by composite foreign keys and RLS; all writes
-- are performed with the caller's verified Supabase JWT.

begin;

create extension if not exists pg_trgm with schema extensions;
create extension if not exists btree_gist with schema extensions;

create table public.catalog_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vertical public.business_vertical not null,
  parent_id uuid,
  name text not null check (length(btrim(name)) between 1 and 120),
  slug text not null check (length(slug) between 1 and 120 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_categories_id_tenant_vertical_unique unique (id, tenant_id, vertical),
  constraint catalog_categories_parent_same_tenant_fk
    foreign key (parent_id, tenant_id, vertical)
    references public.catalog_categories(id, tenant_id, vertical)
    on delete restrict,
  constraint catalog_categories_tenant_vertical_slug_unique unique (tenant_id, vertical, slug)
);

create table public.catalog_products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  vertical public.business_vertical not null,
  name text not null check (length(btrim(name)) between 1 and 180),
  description text,
  sku text,
  barcode text,
  unit_code text not null default 'pcs' check (unit_code ~ '^[A-Za-z0-9._-]{1,16}$'),
  track_inventory boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_products_id_tenant_unique unique (id, tenant_id),
  constraint catalog_products_id_tenant_vertical_unique unique (id, tenant_id, vertical),
  constraint catalog_products_sku_format check (sku is null or length(btrim(sku)) between 1 and 80),
  constraint catalog_products_barcode_format check (barcode is null or length(btrim(barcode)) between 1 and 80)
);

create unique index catalog_products_tenant_sku_unique_idx
  on public.catalog_products (tenant_id, upper(btrim(sku)))
  where sku is not null;
create unique index catalog_products_tenant_barcode_unique_idx
  on public.catalog_products (tenant_id, btrim(barcode))
  where barcode is not null;
create index catalog_categories_tenant_vertical_active_sort_idx
  on public.catalog_categories (tenant_id, vertical, is_active, sort_order, name);
create index catalog_categories_parent_idx
  on public.catalog_categories (tenant_id, vertical, parent_id)
  where parent_id is not null;
create index catalog_categories_parent_fk_idx
  on public.catalog_categories (parent_id, tenant_id, vertical)
  where parent_id is not null;
create index catalog_categories_name_trgm_idx
  on public.catalog_categories using gin (name extensions.gin_trgm_ops);

create index catalog_products_tenant_vertical_active_created_idx
  on public.catalog_products (tenant_id, vertical, is_active, created_at desc, id desc);
create index catalog_products_name_trgm_idx
  on public.catalog_products using gin (name extensions.gin_trgm_ops);

create table public.catalog_product_categories (
  tenant_id uuid not null,
  vertical public.business_vertical not null,
  product_id uuid not null,
  category_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (product_id, category_id),
  constraint catalog_product_categories_product_scope_fk
    foreign key (product_id, tenant_id, vertical)
    references public.catalog_products(id, tenant_id, vertical) on delete cascade,
  constraint catalog_product_categories_category_scope_fk
    foreign key (category_id, tenant_id, vertical)
    references public.catalog_categories(id, tenant_id, vertical) on delete cascade
);
create index catalog_product_categories_tenant_category_idx
  on public.catalog_product_categories (tenant_id, category_id, product_id);
create index catalog_product_categories_product_fk_idx
  on public.catalog_product_categories (product_id, tenant_id, vertical);
create index catalog_product_categories_category_fk_idx
  on public.catalog_product_categories (category_id, tenant_id, vertical);

create table public.catalog_product_variants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  product_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  sku text,
  barcode text,
  attributes jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_product_variants_product_scope_fk
    foreign key (product_id, tenant_id)
    references public.catalog_products(id, tenant_id) on delete cascade,
  constraint catalog_product_variants_id_scope_unique unique (id, tenant_id, product_id),
  constraint catalog_product_variants_sku_format check (sku is null or length(btrim(sku)) between 1 and 80),
  constraint catalog_product_variants_barcode_format check (barcode is null or length(btrim(barcode)) between 1 and 80)
);
create unique index catalog_product_variants_tenant_sku_unique_idx
  on public.catalog_product_variants (tenant_id, upper(btrim(sku)))
  where sku is not null;
create unique index catalog_product_variants_tenant_barcode_unique_idx
  on public.catalog_product_variants (tenant_id, btrim(barcode))
  where barcode is not null;
create index catalog_product_variants_product_active_sort_idx
  on public.catalog_product_variants (tenant_id, product_id, is_active, sort_order, id);
create index catalog_product_variants_product_fk_idx
  on public.catalog_product_variants (product_id, tenant_id);

create table public.catalog_modifier_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  product_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  min_selection integer not null default 0 check (min_selection between 0 and 50),
  max_selection integer not null default 1 check (max_selection between 1 and 50),
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_modifier_groups_selection_range check (min_selection <= max_selection),
  constraint catalog_modifier_groups_product_scope_fk
    foreign key (product_id, tenant_id)
    references public.catalog_products(id, tenant_id) on delete cascade,
  constraint catalog_modifier_groups_id_scope_unique unique (id, tenant_id)
);
create unique index catalog_modifier_groups_product_name_unique_idx
  on public.catalog_modifier_groups (tenant_id, product_id, lower(btrim(name)));
create index catalog_modifier_groups_product_fk_idx
  on public.catalog_modifier_groups (product_id, tenant_id);

create table public.catalog_modifier_options (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  group_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  price_delta numeric(14, 4) not null default 0,
  sort_order integer not null default 0 check (sort_order between 0 and 1000000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_modifier_options_group_scope_fk
    foreign key (group_id, tenant_id)
    references public.catalog_modifier_groups(id, tenant_id) on delete cascade,
  constraint catalog_modifier_options_id_scope_unique unique (id, tenant_id, group_id)
);
create unique index catalog_modifier_options_group_name_unique_idx
  on public.catalog_modifier_options (tenant_id, group_id, lower(btrim(name)));
create index catalog_modifier_options_group_fk_idx
  on public.catalog_modifier_options (group_id, tenant_id);

create table public.catalog_prices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid,
  product_id uuid not null,
  variant_id uuid,
  amount numeric(14, 4) not null check (amount >= 0),
  currency_code text not null default 'EGP' check (currency_code ~ '^[A-Z]{3}$'),
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_prices_effective_window_check
    check (effective_to is null or effective_to > effective_from),
  constraint catalog_prices_branch_scope_fk
    foreign key (branch_id, tenant_id)
    references public.branches(id, tenant_id) on delete cascade,
  constraint catalog_prices_product_scope_fk
    foreign key (product_id, tenant_id)
    references public.catalog_products(id, tenant_id) on delete cascade,
  constraint catalog_prices_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id)
    references public.catalog_product_variants(id, tenant_id, product_id) on delete cascade
);
-- Active prices may be scheduled, but their effective windows must never overlap
-- for the same tenant/product/variant/branch/currency scope. Adjacent [from,to)
-- windows are valid, allowing a price to change exactly at a boundary timestamp.
alter table public.catalog_prices
  add constraint catalog_prices_no_overlapping_active_periods
  exclude using gist (
    tenant_id with =,
    (coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    product_id with =,
    (coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    currency_code with =,
    tstzrange(effective_from, effective_to, '[)') with &&
  ) where (is_active);
create index catalog_prices_lookup_idx
  on public.catalog_prices (tenant_id, product_id, variant_id, branch_id, currency_code, effective_from desc)
  where is_active = true;
create index catalog_prices_branch_fk_idx
  on public.catalog_prices (branch_id, tenant_id)
  where branch_id is not null;
create index catalog_prices_product_fk_idx
  on public.catalog_prices (product_id, tenant_id);
create index catalog_prices_variant_fk_idx
  on public.catalog_prices (variant_id, tenant_id, product_id)
  where variant_id is not null;

create table public.catalog_branch_availability (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  is_available boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_branch_availability_branch_scope_fk
    foreign key (branch_id, tenant_id)
    references public.branches(id, tenant_id) on delete cascade,
  constraint catalog_branch_availability_product_scope_fk
    foreign key (product_id, tenant_id)
    references public.catalog_products(id, tenant_id) on delete cascade,
  constraint catalog_branch_availability_variant_product_scope_fk
    foreign key (variant_id, tenant_id, product_id)
    references public.catalog_product_variants(id, tenant_id, product_id) on delete cascade
);
create unique index catalog_branch_availability_one_item_scope_idx
  on public.catalog_branch_availability (tenant_id, branch_id, product_id, variant_id)
  nulls not distinct;
create index catalog_branch_availability_branch_idx
  on public.catalog_branch_availability (tenant_id, branch_id, is_available, product_id);
create index catalog_branch_availability_branch_fk_idx
  on public.catalog_branch_availability (branch_id, tenant_id);
create index catalog_branch_availability_product_fk_idx
  on public.catalog_branch_availability (product_id, tenant_id);
create index catalog_branch_availability_variant_fk_idx
  on public.catalog_branch_availability (variant_id, tenant_id, product_id)
  where variant_id is not null;

-- Private authorization helpers. They use a fixed search_path and derive identity
-- exclusively from auth.uid(); no browser-supplied user id is accepted.
create or replace function private.tenant_supports_vertical(
  p_tenant_id uuid,
  p_vertical public.business_vertical
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.tenants t
    where t.id = p_tenant_id
      and t.status in ('trialing', 'active')
      and p_vertical = any(t.enabled_verticals)
  );
$$;

create or replace function private.can_manage_catalog(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tenant_memberships tm
    join public.tenants t on t.id = tm.tenant_id
    where tm.tenant_id = p_tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active'
      and tm.role in ('owner', 'admin', 'manager')
      and t.status in ('trialing', 'active')
  );
$$;

create or replace function private.can_manage_catalog_branch(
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
    (
      private.can_manage_tenant(p_tenant_id)
      and (
        p_branch_id is null
        or exists (
          select 1 from public.branches b
          where b.id = p_branch_id
            and b.tenant_id = p_tenant_id
            and b.is_active = true
        )
      )
    )
    or (
      p_branch_id is not null
      and exists (
        select 1
        from public.tenant_memberships tm
        join public.branch_memberships bm
          on bm.membership_id = tm.id
         and bm.tenant_id = tm.tenant_id
        join public.branches b
          on b.id = bm.branch_id
         and b.tenant_id = bm.tenant_id
        join public.tenants t on t.id = tm.tenant_id
        where tm.tenant_id = p_tenant_id
          and tm.user_id = (select auth.uid())
          and tm.status = 'active'
          and tm.role = 'manager'
          and bm.branch_id = p_branch_id
          and b.is_active = true
          and t.status in ('trialing', 'active')
      )
    );
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Tenant ownership is immutable after insert. A user who belongs to two tenants
-- must not be able to re-parent an existing catalog row by updating tenant_id.
create or replace function private.prevent_catalog_tenant_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tenant_id is distinct from old.tenant_id then
    raise exception using errcode = '23514',
      constraint = 'catalog_tenant_id_immutable',
      message = 'Catalog records cannot be moved between tenants';
  end if;
  return new;
end;
$$;

-- Prevent self-parenting and ancestor cycles in the category hierarchy.
create or replace function private.prevent_catalog_category_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cycle boolean;
  v_parent_active boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.tenant_id::text || ':category-tree:' || new.vertical::text, 0)
  );

  if new.parent_id is null then
    return new;
  end if;

  select c.is_active into v_parent_active
  from public.catalog_categories c
  where c.id = new.parent_id
    and c.tenant_id = new.tenant_id
    and c.vertical = new.vertical;

  if not coalesce(v_parent_active, false) then
    raise exception using errcode = '23514', constraint = 'catalog_categories_parent_must_be_active',
      message = 'A category must have an active parent in the same tenant and vertical';
  end if;

  with recursive parent_chain(id, parent_id) as (
    select c.id, c.parent_id
    from public.catalog_categories c
    where c.id = new.parent_id
      and c.tenant_id = new.tenant_id
      and c.vertical = new.vertical
    union
    select parent.id, parent.parent_id
    from public.catalog_categories parent
    join parent_chain child on parent.id = child.parent_id
    where parent.tenant_id = new.tenant_id
      and parent.vertical = new.vertical
  )
  select exists (select 1 from parent_chain where id = new.id) into v_cycle;

  if v_cycle then
    raise exception using errcode = '23514', constraint = 'catalog_categories_no_parent_cycle',
      message = 'A category cannot be its own ancestor';
  end if;

  return new;
end;
$$;

create or replace function private.prevent_archiving_catalog_category_with_active_children()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_active = true and new.is_active = false and exists (
    select 1
    from public.catalog_categories child
    where child.tenant_id = old.tenant_id
      and child.vertical = old.vertical
      and child.parent_id = old.id
      and child.is_active = true
  ) then
    raise exception using errcode = '23514', constraint = 'catalog_categories_active_children',
      message = 'Archive active child categories before archiving this category';
  end if;
  return new;
end;
$$;

-- Product-level and variant-level identifiers share one tenant namespace.
-- Advisory transaction locks serialize cross-table checks so concurrent inserts
-- cannot register the same SKU/barcode on a product and a variant at the same time.
create or replace function private.enforce_catalog_identifier_uniqueness()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conflict boolean;
begin
  if (select auth.uid()) is null and session_user not in ('postgres', 'supabase_admin') then
    raise exception using errcode = '28000', message = 'Authenticated catalog writes are required';
  end if;

  if new.sku is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.tenant_id::text || ':sku:' || upper(btrim(new.sku)), 0)
    );
    if tg_table_name = 'catalog_products' then
      select exists (
        select 1 from public.catalog_product_variants v
        where v.tenant_id = new.tenant_id
          and upper(btrim(v.sku)) = upper(btrim(new.sku))
      ) into v_conflict;
    else
      select exists (
        select 1 from public.catalog_products p
        where p.tenant_id = new.tenant_id
          and upper(btrim(p.sku)) = upper(btrim(new.sku))
      ) into v_conflict;
    end if;
    if v_conflict then
      raise exception using errcode = '23505', constraint = 'catalog_identifiers_tenant_sku_unique',
        message = 'SKU already exists for another product or variant in this tenant';
    end if;
  end if;

  if new.barcode is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.tenant_id::text || ':barcode:' || btrim(new.barcode), 0)
    );
    if tg_table_name = 'catalog_products' then
      select exists (
        select 1 from public.catalog_product_variants v
        where v.tenant_id = new.tenant_id
          and btrim(v.barcode) = btrim(new.barcode)
      ) into v_conflict;
    else
      select exists (
        select 1 from public.catalog_products p
        where p.tenant_id = new.tenant_id
          and btrim(p.barcode) = btrim(new.barcode)
      ) into v_conflict;
    end if;
    if v_conflict then
      raise exception using errcode = '23505', constraint = 'catalog_identifiers_tenant_barcode_unique',
        message = 'Barcode already exists for another product or variant in this tenant';
    end if;
  end if;

  return new;
end;
$$;

create trigger catalog_products_identifier_uniqueness
  before insert or update of sku, barcode, tenant_id on public.catalog_products
  for each row execute function private.enforce_catalog_identifier_uniqueness();
create trigger catalog_product_variants_identifier_uniqueness
  before insert or update of sku, barcode, tenant_id on public.catalog_product_variants
  for each row execute function private.enforce_catalog_identifier_uniqueness();

create trigger catalog_categories_prevent_cycle
  before insert or update of parent_id, tenant_id, vertical on public.catalog_categories
  for each row execute function private.prevent_catalog_category_cycle();
create trigger catalog_categories_prevent_archiving_parent
  before update of is_active on public.catalog_categories
  for each row execute function private.prevent_archiving_catalog_category_with_active_children();

create trigger catalog_categories_tenant_immutable
  before update of tenant_id on public.catalog_categories
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_products_tenant_immutable
  before update of tenant_id on public.catalog_products
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_product_categories_tenant_immutable
  before update of tenant_id on public.catalog_product_categories
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_product_variants_tenant_immutable
  before update of tenant_id on public.catalog_product_variants
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_modifier_groups_tenant_immutable
  before update of tenant_id on public.catalog_modifier_groups
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_modifier_options_tenant_immutable
  before update of tenant_id on public.catalog_modifier_options
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_prices_tenant_immutable
  before update of tenant_id on public.catalog_prices
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_branch_availability_tenant_immutable
  before update of tenant_id on public.catalog_branch_availability
  for each row execute function private.prevent_catalog_tenant_change();
create trigger catalog_categories_set_updated_at
  before update on public.catalog_categories
  for each row execute function private.set_updated_at();
create trigger catalog_products_set_updated_at
  before update on public.catalog_products
  for each row execute function private.set_updated_at();
create trigger catalog_product_variants_set_updated_at
  before update on public.catalog_product_variants
  for each row execute function private.set_updated_at();
create trigger catalog_modifier_groups_set_updated_at
  before update on public.catalog_modifier_groups
  for each row execute function private.set_updated_at();
create trigger catalog_modifier_options_set_updated_at
  before update on public.catalog_modifier_options
  for each row execute function private.set_updated_at();
create trigger catalog_prices_set_updated_at
  before update on public.catalog_prices
  for each row execute function private.set_updated_at();
create trigger catalog_branch_availability_set_updated_at
  before update on public.catalog_branch_availability
  for each row execute function private.set_updated_at();

alter table public.catalog_categories enable row level security;
alter table public.catalog_products enable row level security;
alter table public.catalog_product_categories enable row level security;
alter table public.catalog_product_variants enable row level security;
alter table public.catalog_modifier_groups enable row level security;
alter table public.catalog_modifier_options enable row level security;
alter table public.catalog_prices enable row level security;
alter table public.catalog_branch_availability enable row level security;

create policy catalog_categories_select_member
  on public.catalog_categories for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_categories_insert_manager
  on public.catalog_categories for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_categories_update_manager
  on public.catalog_categories for update to authenticated
  using (private.can_manage_catalog(tenant_id))
  with check (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_products_select_member
  on public.catalog_products for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_products_insert_manager
  on public.catalog_products for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_products_update_manager
  on public.catalog_products for update to authenticated
  using (private.can_manage_catalog(tenant_id))
  with check (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_product_categories_select_member
  on public.catalog_product_categories for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
  );
create policy catalog_product_categories_insert_manager
  on public.catalog_product_categories for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and private.tenant_supports_vertical(tenant_id, vertical)
    and exists (
      select 1 from public.catalog_categories c
      where c.id = category_id
        and c.tenant_id = catalog_product_categories.tenant_id
        and c.vertical = catalog_product_categories.vertical
        and c.is_active = true
    )
  );
create policy catalog_product_variants_select_member
  on public.catalog_product_variants for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_product_variants.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_product_variants_insert_manager
  on public.catalog_product_variants for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_product_variants.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_product_variants_update_manager
  on public.catalog_product_variants for update to authenticated
  using (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_product_variants.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  )
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_product_variants.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_modifier_groups_select_member
  on public.catalog_modifier_groups for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id
        and p.tenant_id = catalog_modifier_groups.tenant_id
        and p.vertical = 'restaurant'
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_modifier_groups_insert_manager
  on public.catalog_modifier_groups for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id
        and p.tenant_id = catalog_modifier_groups.tenant_id
        and p.vertical = 'restaurant'
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_modifier_groups_update_manager
  on public.catalog_modifier_groups for update to authenticated
  using (private.can_manage_catalog(tenant_id))
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id
        and p.tenant_id = catalog_modifier_groups.tenant_id
        and p.vertical = 'restaurant'
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_modifier_options_select_member
  on public.catalog_modifier_options for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and exists (
      select 1 from public.catalog_modifier_groups mg
      where mg.id = group_id and mg.tenant_id = catalog_modifier_options.tenant_id
    )
  );
create policy catalog_modifier_options_insert_manager
  on public.catalog_modifier_options for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_modifier_groups mg
      where mg.id = group_id and mg.tenant_id = catalog_modifier_options.tenant_id
    )
  );
create policy catalog_modifier_options_update_manager
  on public.catalog_modifier_options for update to authenticated
  using (private.can_manage_catalog(tenant_id))
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_modifier_groups mg
      where mg.id = group_id and mg.tenant_id = catalog_modifier_options.tenant_id
    )
  );
create policy catalog_prices_select_member
  on public.catalog_prices for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and (branch_id is null or private.can_access_branch(tenant_id, branch_id))
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_prices.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_prices_insert_manager
  on public.catalog_prices for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_prices.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
    and (
      (branch_id is null and private.can_manage_tenant(tenant_id))
      or (branch_id is not null and private.can_manage_catalog_branch(tenant_id, branch_id))
    )
  );
create policy catalog_prices_update_manager
  on public.catalog_prices for update to authenticated
  using (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_prices.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
    and (
      (branch_id is null and private.can_manage_tenant(tenant_id))
      or (branch_id is not null and private.can_manage_catalog_branch(tenant_id, branch_id))
    )
  )
  with check (
    private.can_manage_catalog(tenant_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_prices.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
    and (
      (branch_id is null and private.can_manage_tenant(tenant_id))
      or (branch_id is not null and private.can_manage_catalog_branch(tenant_id, branch_id))
    )
  );
create policy catalog_branch_availability_select_member
  on public.catalog_branch_availability for select to authenticated
  using (
    private.has_active_tenant_membership(tenant_id)
    and private.can_access_branch(tenant_id, branch_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_branch_availability.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_branch_availability_insert_manager
  on public.catalog_branch_availability for insert to authenticated
  with check (
    private.can_manage_catalog(tenant_id)
    and private.can_manage_catalog_branch(tenant_id, branch_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_branch_availability.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
create policy catalog_branch_availability_update_manager
  on public.catalog_branch_availability for update to authenticated
  using (
    private.can_manage_catalog(tenant_id)
    and private.can_manage_catalog_branch(tenant_id, branch_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_branch_availability.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  )
  with check (
    private.can_manage_catalog(tenant_id)
    and private.can_manage_catalog_branch(tenant_id, branch_id)
    and exists (
      select 1 from public.catalog_products p
      where p.id = product_id and p.tenant_id = catalog_branch_availability.tenant_id
        and private.tenant_supports_vertical(p.tenant_id, p.vertical)
    )
  );
-- Atomic product command: the row and category links either all commit or all roll back.
-- SECURITY INVOKER preserves the caller's grants and RLS policies.
create or replace function public.create_catalog_product_with_categories(
  p_tenant_id uuid,
  p_vertical public.business_vertical,
  p_name text,
  p_description text default null,
  p_sku text default null,
  p_barcode text default null,
  p_unit_code text default 'pcs',
  p_track_inventory boolean default true,
  p_category_ids uuid[] default array[]::uuid[]
)
returns public.catalog_products
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_product public.catalog_products;
begin
  if p_category_ids is null or cardinality(p_category_ids) > 100 then
    raise exception using errcode = '22023', message = 'Invalid category selection';
  end if;

  insert into public.catalog_products (
    tenant_id, vertical, name, description, sku, barcode, unit_code, track_inventory
  ) values (
    p_tenant_id, p_vertical, p_name, p_description, p_sku, p_barcode, p_unit_code, p_track_inventory
  ) returning * into v_product;

  if cardinality(p_category_ids) > 0 then
    insert into public.catalog_product_categories (tenant_id, vertical, product_id, category_id)
    select p_tenant_id, p_vertical, v_product.id, selected.category_id
    from unnest(p_category_ids) as selected(category_id)
    on conflict (product_id, category_id) do nothing;
  end if;

  return v_product;
end;
$$;

-- New public-schema tables are explicitly granted; RLS decides which rows and
-- operations each authenticated caller may use. Anonymous access is not allowed.
revoke all on public.catalog_categories, public.catalog_products,
  public.catalog_product_categories, public.catalog_product_variants,
  public.catalog_modifier_groups, public.catalog_modifier_options,
  public.catalog_prices, public.catalog_branch_availability
  from public, anon, authenticated;

grant select, insert, update on public.catalog_categories,
  public.catalog_products, public.catalog_product_variants,
  public.catalog_modifier_groups, public.catalog_modifier_options,
  public.catalog_prices, public.catalog_branch_availability to authenticated;
grant select, insert on public.catalog_product_categories to authenticated;

revoke all on function public.create_catalog_product_with_categories(
  uuid, public.business_vertical, text, text, text, text, text, boolean, uuid[]
) from public, anon, authenticated;
revoke all on function private.tenant_supports_vertical(uuid, public.business_vertical)
  from public, anon, authenticated;
revoke all on function private.can_manage_catalog(uuid)
  from public, anon, authenticated;
revoke all on function private.can_manage_catalog_branch(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.set_updated_at()
  from public, anon, authenticated;
revoke all on function private.prevent_catalog_tenant_change()
  from public, anon, authenticated;
revoke all on function private.prevent_catalog_category_cycle()
  from public, anon, authenticated;
revoke all on function private.prevent_archiving_catalog_category_with_active_children()
  from public, anon, authenticated;
revoke all on function private.enforce_catalog_identifier_uniqueness()
  from public, anon, authenticated;
grant execute on function public.create_catalog_product_with_categories(
  uuid, public.business_vertical, text, text, text, text, text, boolean, uuid[]
) to authenticated;
grant execute on function private.tenant_supports_vertical(uuid, public.business_vertical)
  to authenticated;
grant execute on function private.can_manage_catalog(uuid)
  to authenticated;
grant execute on function private.can_manage_catalog_branch(uuid, uuid)
  to authenticated;

commit;
