-- Allow only the trusted platform super-admin to review their own submitted
-- inventory count session. Ordinary submitters remain blocked. The override is
-- explicitly recorded in inventory_audit_events.
DO $migration$
DECLARE
  v_definition text;
  v_old text := 'if v_session.submitted_by = v_actor then raise exception ''The submitter cannot approve their own count'' using errcode = ''42501''; end if;';
  v_new text := 'if v_session.submitted_by = v_actor and not private.is_platform_super_admin() then raise exception ''The submitter cannot approve their own count'' using errcode = ''42501''; end if;
  if v_session.submitted_by = v_actor and private.is_platform_super_admin() then
    insert into public.inventory_audit_events (
      tenant_id, branch_id, entity_type, entity_id, action, metadata, actor_id
    )
    values (
      v_session.tenant_id, v_session.branch_id, ''count_session'', v_session.id,
      ''count_self_approval_override'',
      pg_catalog.jsonb_build_object(
        ''reason'', ''Platform super-admin self-approval override'',
        ''submitted_by'', v_session.submitted_by,
        ''approved_by'', v_actor
      ),
      v_actor
    );
  end if;';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.review_inventory_count_session(uuid,text,text)'::regprocedure
  ) INTO v_definition;

  IF pg_catalog.strpos(v_definition, 'count_self_approval_override') > 0 THEN
    RETURN;
  END IF;

  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Expected self-approval guard was not found; migration aborted';
  END IF;

  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$migration$;
