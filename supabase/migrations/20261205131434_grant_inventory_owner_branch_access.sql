begin;

-- Ensure tenant owners/admins have branch visibility even if branch_memberships
-- contains no row for them. This preserves tenant isolation and never grants
-- access to another tenant.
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

-- Inventory management is allowed to tenant owners/admins across all their
-- active branches, while manager/inventory roles remain explicitly branch-scoped.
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

-- Approval may be performed by owners/admins and assigned managers.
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

revoke all on function private.can_access_branch(uuid, uuid) from public, anon;
revoke all on function private.can_manage_inventory_branch(uuid, uuid) from public, anon;
revoke all on function private.can_approve_inventory_branch(uuid, uuid) from public, anon;
grant execute on function private.can_access_branch(uuid, uuid) to authenticated;
grant execute on function private.can_manage_inventory_branch(uuid, uuid) to authenticated;
grant execute on function private.can_approve_inventory_branch(uuid, uuid) to authenticated;

commit;;
