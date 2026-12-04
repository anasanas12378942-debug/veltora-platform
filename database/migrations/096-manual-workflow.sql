BEGIN;
DO $$
BEGIN
    IF current_database() <> 'veltora' THEN
        RAISE EXCEPTION 'Expected original local veltora database';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM finance.system_settings WHERE id=1 AND real_payments_enabled=false) THEN
        RAISE EXCEPTION 'Unexpected financial mode';
    END IF;
END;
$$;
CREATE OR REPLACE FUNCTION membership.admin_review_registration(
    p_admin UUID, p_user UUID, p_document UUID, p_decision TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog, pg_temp
AS $function$
BEGIN
    PERFORM projects.require_super_admin(p_admin);
    IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') THEN
        RAISE EXCEPTION 'INVALID DECISION';
    END IF;
    IF identity.admin_review_identity(p_admin,p_user,p_document,p_decision) IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;
    IF p_decision='approved' THEN
        PERFORM membership.submit_join_request(p_user);
    END IF;
    RETURN TRUE;
END;
$function$;
REVOKE ALL ON FUNCTION membership.admin_review_registration(UUID,UUID,UUID,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION membership.admin_review_registration(UUID,UUID,UUID,TEXT) TO veltora_admin_auth;
COMMIT;
