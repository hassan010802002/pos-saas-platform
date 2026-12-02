-- POS SaaS Platform — tenant/auth foundation.
-- Apply only to a dedicated POS SaaS Supabase project or local Supabase.
-- Shared-schema tenancy with explicit tenant and branch boundaries.

begin;

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create type public.business_vertical as enum ('restaurant', 'retail');
create type public.tenant_status as enum ('trialing', 'active', 'suspended', 'cancelled');
create type public.membership_status as enum ('invited', 'active', 'suspended');
create type public.membership_role as enum ('owner', 'admin', 'manager', 'cashier', 'inventory', 'viewer');

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status public.tenant_status not null default 'trialing',
  enabled_verticals public.business_vertical[] not null
    default array['restaurant']::public.business_vertical[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenants_enabled_verticals_nonempty check (cardinality(enabled_verticals) >= 1)
);

create table public.tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.membership_role not null default 'viewer',
  status public.membership_status not null default 'invited',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_memberships_tenant_user_unique unique (tenant_id, user_id),
  constraint tenant_memberships_id_tenant_unique unique (id, tenant_id)
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
  name text not null check (length(btrim(name)) between 2 and 160),
  timezone text not null default 'Africa/Cairo',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branches_tenant_code_unique unique (tenant_id, code),
  constraint branches_id_tenant_unique unique (id, tenant_id)
);

create table public.branch_memberships (
  tenant_id uuid not null,
  branch_id uuid not null,
  membership_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (branch_id, membership_id),
  constraint branch_memberships_branch_tenant_fk
    foreign key (branch_id, tenant_id)
    references public.branches(id, tenant_id) on delete cascade,
  constraint branch_memberships_member_tenant_fk
    foreign key (membership_id, tenant_id)
    references public.tenant_memberships(id, tenant_id) on delete cascade
);

create index tenant_memberships_user_status_tenant_idx
  on public.tenant_memberships (user_id, status, tenant_id);
create index tenant_memberships_tenant_id_idx
  on public.tenant_memberships (tenant_id);
create index tenant_memberships_invited_by_idx
  on public.tenant_memberships (invited_by)
  where invited_by is not null;
create index branches_tenant_active_idx
  on public.branches (tenant_id, is_active);
create index branch_memberships_branch_tenant_idx
  on public.branch_memberships (branch_id, tenant_id);
create index branch_memberships_membership_tenant_idx
  on public.branch_memberships (membership_id, tenant_id);

-- These helpers are SECURITY DEFINER to avoid recursive RLS evaluation when a policy
-- needs to inspect tenant_memberships or branch_memberships. They live outside the
-- exposed public schema and have a fixed search_path.
create or replace function private.has_active_tenant_membership(p_tenant_id uuid)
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
      and t.status in ('trialing', 'active')
  );
$$;

create or replace function private.can_manage_tenant(p_tenant_id uuid)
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
      and t.status in ('trialing', 'active')
      and tm.role in ('owner', 'admin')
  );
$$;

create or replace function private.can_access_branch(p_tenant_id uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_active_tenant_membership(p_tenant_id)
    and (
      private.can_manage_tenant(p_tenant_id)
      or exists (
        select 1
        from public.tenant_memberships tm
        join public.branch_memberships bm
          on bm.membership_id = tm.id
         and bm.tenant_id = tm.tenant_id
        where tm.tenant_id = p_tenant_id
          and tm.user_id = (select auth.uid())
          and tm.status = 'active'
          and bm.branch_id = p_branch_id
      )
    );
$$;

-- The only SECURITY DEFINER write operation: creates the tenant and its initial
-- owner/branch in one transaction and binds ownership to auth.uid().
create or replace function private.create_tenant_with_owner(
  p_name text,
  p_slug text,
  p_enabled_verticals public.business_vertical[],
  p_branch_name text,
  p_branch_code text
)
returns table (tenant_id uuid, branch_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_tenant_id uuid;
  v_branch_id uuid;
  v_membership_id uuid;
  v_slug text := lower(btrim(p_slug));
  v_branch_code text := upper(btrim(p_branch_code));
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if p_name is null or length(btrim(p_name)) not between 2 and 160 then
    raise exception using errcode = '22023', message = 'Invalid tenant name';
  end if;

  if v_slug is null or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) > 63 then
    raise exception using errcode = '22023', message = 'Invalid tenant slug';
  end if;

  if p_enabled_verticals is null or cardinality(p_enabled_verticals) < 1
     or cardinality(p_enabled_verticals) > 2 then
    raise exception using errcode = '22023', message = 'At least one supported business vertical is required';
  end if;

  if (select count(distinct vertical) from unnest(p_enabled_verticals) as items(vertical))
     <> cardinality(p_enabled_verticals) then
    raise exception using errcode = '22023', message = 'Duplicate business verticals are not allowed';
  end if;

  if p_branch_name is null or length(btrim(p_branch_name)) not between 2 and 160 then
    raise exception using errcode = '22023', message = 'Invalid branch name';
  end if;

  if v_branch_code is null or v_branch_code !~ '^[A-Z0-9][A-Z0-9_-]{0,31}$' then
    raise exception using errcode = '22023', message = 'Invalid branch code';
  end if;

  insert into public.tenants (name, slug, enabled_verticals)
  values (btrim(p_name), v_slug, p_enabled_verticals)
  returning id into v_tenant_id;

  insert into public.tenant_memberships (tenant_id, user_id, role, status)
  values (v_tenant_id, v_user_id, 'owner', 'active')
  returning id into v_membership_id;

  insert into public.branches (tenant_id, code, name)
  values (v_tenant_id, v_branch_code, btrim(p_branch_name))
  returning id into v_branch_id;

  insert into public.branch_memberships (tenant_id, branch_id, membership_id)
  values (v_tenant_id, v_branch_id, v_membership_id);

  return query select v_tenant_id, v_branch_id;
end;
$$;

-- Public PostgREST entry point is invoker-rights only. The private helper performs
-- the operation after verifying that a real authenticated user is present.
create or replace function public.create_tenant_with_owner(
  p_name text,
  p_slug text,
  p_enabled_verticals public.business_vertical[],
  p_branch_name text,
  p_branch_code text
)
returns table (tenant_id uuid, branch_id uuid)
language sql
security invoker
set search_path = ''
as $$
  select *
  from private.create_tenant_with_owner(
    p_name,
    p_slug,
    p_enabled_verticals,
    p_branch_name,
    p_branch_code
  );
$$;

alter table public.tenants enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.branches enable row level security;
alter table public.branch_memberships enable row level security;

create policy tenants_select_active_member
  on public.tenants for select to authenticated
  using (private.has_active_tenant_membership(id));

create policy tenant_memberships_select_self_or_tenant_admin
  on public.tenant_memberships for select to authenticated
  using (
    (user_id = (select auth.uid()) and private.has_active_tenant_membership(tenant_id))
    or private.can_manage_tenant(tenant_id)
  );

create policy branches_select_assigned_branch_or_tenant_admin
  on public.branches for select to authenticated
  using (private.can_access_branch(tenant_id, id));

create policy branch_memberships_select_self_or_tenant_admin
  on public.branch_memberships for select to authenticated
  using (
    private.can_manage_tenant(tenant_id)
    or exists (
      select 1
      from public.tenant_memberships tm
      where tm.id = membership_id
        and tm.tenant_id = branch_memberships.tenant_id
        and tm.user_id = (select auth.uid())
        and tm.status = 'active'
    )
  );

-- Clients may read only rows covered by RLS. Writes are exposed only through the RPC.
revoke all on public.tenants, public.tenant_memberships, public.branches, public.branch_memberships
  from anon, authenticated;
grant select on public.tenants, public.tenant_memberships, public.branches, public.branch_memberships
  to authenticated;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on function private.has_active_tenant_membership(uuid) from public, anon, authenticated;
revoke all on function private.can_manage_tenant(uuid) from public, anon, authenticated;
revoke all on function private.can_access_branch(uuid, uuid) from public, anon, authenticated;
revoke all on function private.create_tenant_with_owner(text, text, public.business_vertical[], text, text)
  from public, anon, authenticated;
grant execute on function private.has_active_tenant_membership(uuid) to authenticated;
grant execute on function private.can_manage_tenant(uuid) to authenticated;
grant execute on function private.can_access_branch(uuid, uuid) to authenticated;
grant execute on function private.create_tenant_with_owner(text, text, public.business_vertical[], text, text)
  to authenticated;

revoke all on function public.create_tenant_with_owner(text, text, public.business_vertical[], text, text)
  from public, anon, authenticated;
grant execute on function public.create_tenant_with_owner(text, text, public.business_vertical[], text, text)
  to authenticated;

commit;
