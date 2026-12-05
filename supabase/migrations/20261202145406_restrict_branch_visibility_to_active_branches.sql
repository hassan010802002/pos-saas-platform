begin;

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

commit;;
