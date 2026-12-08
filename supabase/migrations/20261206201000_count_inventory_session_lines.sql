begin;

-- ---------------------------------------------------------------------------
-- Bounded count-session listing.
--
-- `listCountSessions` embedded `inventory_count_lines` into every session of
-- the requested page so it could report "N lines, M counted". A count session
-- snapshots every stock scope of its branch, so a branch with thousands of
-- SKUs produced a page that carried tens of thousands of embedded rows -
-- an unbounded payload for a screen that only needs two numbers per session.
--
-- The totals are now aggregated in the database and returned as one row per
-- session, so the list payload is bounded by the page size.
--
-- The aggregate is SECURITY INVOKER so the row level security policies on
-- public.inventory_count_lines still decide which lines are visible.
-- ---------------------------------------------------------------------------

create or replace function private.inventory_count_session_line_totals(p_session_ids uuid[])
returns table (
  session_id uuid,
  line_count bigint,
  counted_line_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    l.session_id as session_id,
    pg_catalog.count(*)::bigint as line_count,
    pg_catalog.count(l.counted_quantity)::bigint as counted_line_count
  from public.inventory_count_lines l
  where l.session_id = any(p_session_ids)
  group by l.session_id;
$$;

revoke all on function private.inventory_count_session_line_totals(uuid[])
  from public, anon;

grant execute on function private.inventory_count_session_line_totals(uuid[])
  to authenticated, service_role;

create or replace function public.inventory_count_session_line_totals(p_session_ids uuid[])
returns table (
  session_id uuid,
  line_count bigint,
  counted_line_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.inventory_count_session_line_totals($1);
$$;

revoke all on function public.inventory_count_session_line_totals(uuid[])
  from public, anon;

grant execute on function public.inventory_count_session_line_totals(uuid[])
  to authenticated, service_role;

comment on function public.inventory_count_session_line_totals(uuid[]) is
  'Aggregated line counts per count session. Replaces embedding every count line in the session list.';

commit;
