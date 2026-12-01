BEGIN;

CREATE OR REPLACE FUNCTION membership.admin_review_registration(
    p_admin UUID,
    p_user UUID,
    p_document UUID,
    p_decision TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
    v_request UUID;
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    IF p_decision IS NULL OR
       p_decision NOT IN ('approved','rejected') THEN
        RAISE EXCEPTION 'INVALID DECISION';
    END IF;

    IF identity.admin_review_identity(
        p_admin,p_user,p_document,p_decision
    ) IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;

    IF p_decision='rejected' THEN
        RETURN TRUE;
    END IF;

    v_request := membership.submit_join_request(p_user);

    IF membership.review_and_activate(
        p_admin,
        v_request,
        'approved',
        'TEST-' || v_request::TEXT,
        'Unified registration approval'
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'REGISTRATION APPROVAL FAILED';
    END IF;

    RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION
membership.admin_review_registration(UUID,UUID,UUID,TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
membership.admin_review_registration(UUID,UUID,UUID,TEXT)
TO veltora_admin_auth;

COMMIT;