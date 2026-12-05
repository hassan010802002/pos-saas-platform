BEGIN;

CREATE INDEX IF NOT EXISTS inventory_adjustment_requests_branch_fk_idx ON public.inventory_adjustment_requests (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_adjustment_requests_product_fk_idx ON public.inventory_adjustment_requests (product_id, tenant_id, vertical);
CREATE INDEX IF NOT EXISTS inventory_adjustment_requests_requested_by_fk_idx ON public.inventory_adjustment_requests (requested_by);
CREATE INDEX IF NOT EXISTS inventory_adjustment_requests_reviewed_by_fk_idx ON public.inventory_adjustment_requests (reviewed_by);
CREATE INDEX IF NOT EXISTS inventory_adjustment_requests_variant_fk_idx ON public.inventory_adjustment_requests (variant_id, tenant_id, product_id);
CREATE INDEX IF NOT EXISTS inventory_audit_events_actor_fk_idx ON public.inventory_audit_events (actor_id);
CREATE INDEX IF NOT EXISTS inventory_audit_events_branch_fk_idx ON public.inventory_audit_events (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_count_lines_product_fk_idx ON public.inventory_count_lines (product_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_count_lines_session_fk_idx ON public.inventory_count_lines (session_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_count_lines_variant_fk_idx ON public.inventory_count_lines (variant_id, tenant_id, product_id);
CREATE INDEX IF NOT EXISTS inventory_count_sessions_branch_fk_idx ON public.inventory_count_sessions (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_count_sessions_created_by_fk_idx ON public.inventory_count_sessions (created_by);
CREATE INDEX IF NOT EXISTS inventory_count_sessions_reviewed_by_fk_idx ON public.inventory_count_sessions (reviewed_by);
CREATE INDEX IF NOT EXISTS inventory_count_sessions_submitted_by_fk_idx ON public.inventory_count_sessions (submitted_by);
CREATE INDEX IF NOT EXISTS inventory_stock_balances_branch_fk_idx ON public.inventory_stock_balances (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_stock_balances_product_fk_idx ON public.inventory_stock_balances (product_id, tenant_id, vertical);
CREATE INDEX IF NOT EXISTS inventory_stock_balances_variant_fk_idx ON public.inventory_stock_balances (variant_id, tenant_id, product_id);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_branch_fk_idx ON public.inventory_stock_movements (branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_count_session_fk_idx ON public.inventory_stock_movements (count_session_id);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_created_by_fk_idx ON public.inventory_stock_movements (created_by);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_product_fk_idx ON public.inventory_stock_movements (product_id, tenant_id, vertical);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_transfer_fk_idx ON public.inventory_stock_movements (transfer_id);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_variant_fk_idx ON public.inventory_stock_movements (variant_id, tenant_id, product_id);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_created_by_fk_idx ON public.inventory_stock_transfers (created_by);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_destination_branch_fk_idx ON public.inventory_stock_transfers (to_branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_destination_movement_fk_idx ON public.inventory_stock_transfers (destination_movement_id);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_product_fk_idx ON public.inventory_stock_transfers (product_id, tenant_id, vertical);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_source_branch_fk_idx ON public.inventory_stock_transfers (from_branch_id, tenant_id);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_source_movement_fk_idx ON public.inventory_stock_transfers (source_movement_id);
CREATE INDEX IF NOT EXISTS inventory_stock_transfers_variant_fk_idx ON public.inventory_stock_transfers (variant_id, tenant_id, product_id);

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

ALTER FUNCTION public.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) SET SCHEMA private;
ALTER FUNCTION public.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) SET SCHEMA private;
ALTER FUNCTION public.review_inventory_adjustment(uuid, text, text) SET SCHEMA private;
ALTER FUNCTION public.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) SET SCHEMA private;
ALTER FUNCTION public.set_inventory_count_line(uuid, uuid, numeric, text) SET SCHEMA private;
ALTER FUNCTION public.submit_inventory_count_session(uuid) SET SCHEMA private;
ALTER FUNCTION public.review_inventory_count_session(uuid, text, text) SET SCHEMA private;

REVOKE ALL ON FUNCTION private.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.review_inventory_adjustment(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.set_inventory_count_line(uuid, uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.submit_inventory_count_session(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.review_inventory_count_session(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.review_inventory_adjustment(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.set_inventory_count_line(uuid, uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.submit_inventory_count_session(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.review_inventory_count_session(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_inventory_stock_transfer(p_tenant_id uuid, p_from_branch_id uuid, p_to_branch_id uuid, p_vertical public.business_vertical, p_product_id uuid, p_variant_id uuid, p_quantity numeric, p_idempotency_key uuid, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.create_inventory_stock_transfer($1,$2,$3,$4,$5,$6,$7,$8,$9); $$;
CREATE OR REPLACE FUNCTION public.request_inventory_adjustment(p_tenant_id uuid, p_branch_id uuid, p_vertical public.business_vertical, p_product_id uuid, p_variant_id uuid, p_quantity_delta numeric, p_reason text, p_idempotency_key uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.request_inventory_adjustment($1,$2,$3,$4,$5,$6,$7,$8); $$;
CREATE OR REPLACE FUNCTION public.review_inventory_adjustment(p_request_id uuid, p_decision text, p_review_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.review_inventory_adjustment($1,$2,$3); $$;
CREATE OR REPLACE FUNCTION public.create_inventory_count_session(p_tenant_id uuid, p_branch_id uuid, p_vertical public.business_vertical, p_idempotency_key uuid, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.create_inventory_count_session($1,$2,$3,$4,$5); $$;
CREATE OR REPLACE FUNCTION public.set_inventory_count_line(p_session_id uuid, p_line_id uuid, p_counted_quantity numeric, p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.set_inventory_count_line($1,$2,$3,$4); $$;
CREATE OR REPLACE FUNCTION public.submit_inventory_count_session(p_session_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.submit_inventory_count_session($1); $$;
CREATE OR REPLACE FUNCTION public.review_inventory_count_session(p_session_id uuid, p_decision text, p_review_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.review_inventory_count_session($1,$2,$3); $$;

REVOKE ALL ON FUNCTION public.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_inventory_adjustment(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_inventory_count_line(uuid, uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_inventory_count_session(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_inventory_count_session(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_inventory_stock_transfer(uuid, uuid, uuid, public.business_vertical, uuid, uuid, numeric, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_inventory_adjustment(uuid, uuid, public.business_vertical, uuid, uuid, numeric, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_inventory_adjustment(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_inventory_count_session(uuid, uuid, public.business_vertical, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_inventory_count_line(uuid, uuid, numeric, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.submit_inventory_count_session(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.review_inventory_count_session(uuid, text, text) TO authenticated, service_role;

COMMIT;;
