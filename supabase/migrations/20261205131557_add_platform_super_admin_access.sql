begin;

create table if not exists private.platform_super_admins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  note text
);

comment on table private.platform_super_admins is
  'Trusted platform-level administrators. Never expose through the Data API or allow authenticated users to modify this table.';

revoke all on table private.platform_super_admins from public, anon, authenticated;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_platform_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from private.platform_super_admins a
      where a.user_id = (select auth.uid())
    );
$$;

revoke all on function private.is_platform_super_admin() from public, anon;
grant execute on function private.is_platform_super_admin() to authenticated;

create or replace function private.has_active_tenant_membership(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_super_admin()
    or exists (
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
  select private.is_platform_super_admin()
    or exists (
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

create or replace function private.can_manage_catalog(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_super_admin()
    or exists (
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
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.tenants t
      where t.id = p_tenant_id
        and (
          private.is_platform_super_admin()
          or (
            t.status in ('trialing', 'active')
            and p_vertical = any(t.enabled_verticals)
          )
        )
    );
$$;

-- Owners/admins can already manage all their tenant branches; the trusted
-- platform super-admin receives the same branch-scoped application capability
-- for every tenant without exposing PostgreSQL superuser/service_role.
create or replace function private.can_access_branch(p_tenant_id uuid, p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.has_active_tenant_membership(p_tenant_id)
    and exists (
      select 1
      from public.branches b
      where b.id = p_branch_id
        and b.tenant_id = p_tenant_id
        and b.is_active = true
    )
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
    and (
      private.is_platform_super_admin()
      or exists (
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
      )
    );
$$;

create or replace function private.can_approve_inventory_branch(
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
    and (
      private.is_platform_super_admin()
      or exists (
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
                select 1
                from public.branch_memberships bm
                where bm.membership_id = tm.id
                  and bm.tenant_id = p_tenant_id
                  and bm.branch_id = p_branch_id
              )
            )
          )
      )
    );
$$;

-- Permit platform super-admin to read tenant-scoped user profiles for
-- support/administration; no write privileges are granted here.
drop policy if exists user_profiles_select_own on public.user_profiles;
create policy user_profiles_select_own_or_platform_admin
  on public.user_profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_platform_super_admin()
  );

-- Grant the platform role through this trusted private allow-list.
--
-- The bootstrap administrator is a specific account that only exists in the
-- environment where the platform role was granted. The table references
-- auth.users(id), so inserting unconditionally makes this migration fail with
-- a foreign-key violation (SQLSTATE 23503) on every fresh database - which
-- breaks `supabase db reset`, CI, and any new environment bootstrap.
--
-- Guard the insert on the referenced auth user actually existing. On the
-- environment that owns the account the grant is applied exactly as before; on
-- any other database the statement is a no-op instead of a hard failure. The
-- grant remains an explicit operator action, never an automatic side effect.
insert into private.platform_super_admins (user_id, granted_by, note)
select
  'ef166ef0-bae1-424b-b90a-4d87af5ad332'::uuid,
  null,
  'Initial platform super administrator requested by the project owner'
where exists (
  select 1
  from auth.users
  where id = 'ef166ef0-bae1-424b-b90a-4d87af5ad332'::uuid
)
on conflict (user_id) do nothing;

commit;;
