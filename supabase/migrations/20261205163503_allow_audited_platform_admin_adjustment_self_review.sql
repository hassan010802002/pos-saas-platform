do $migration$
declare
  v_definition text;
  v_old_guard text := 'if v_request.requested_by = v_actor then raise exception ''The requester cannot approve their own adjustment'' using errcode = ''42501''; end if;';
  v_new_guard text := 'if v_request.requested_by = v_actor and not private.is_platform_super_admin() then raise exception ''The requester cannot approve their own adjustment'' using errcode = ''42501''; end if;';
  v_old_audit text := 'pg_catalog.jsonb_build_object(''movement_id'', v_movement_id, ''review_note'', v_request.review_note), v_actor);';
  v_new_audit text := 'pg_catalog.jsonb_build_object(''movement_id'', v_movement_id, ''review_note'', v_request.review_note, ''platform_super_admin_self_review'', (v_request.requested_by = v_actor and private.is_platform_super_admin())), v_actor);';
begin
  select pg_catalog.pg_get_functiondef('private.review_inventory_adjustment(uuid,text,text)'::regprocedure)
    into v_definition;
  if pg_catalog.strpos(v_definition, v_old_guard) = 0 then
    raise exception 'Expected self-review guard was not found; no function change applied';
  end if;
  if pg_catalog.strpos(v_definition, v_old_audit) = 0 then
    raise exception 'Expected audit insert was not found; no function change applied';
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old_guard, v_new_guard);
  v_definition := pg_catalog.replace(v_definition, v_old_audit, v_new_audit);
  execute v_definition;
end
$migration$;;
