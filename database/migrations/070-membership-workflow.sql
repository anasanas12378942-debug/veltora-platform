BEGIN;

CREATE OR REPLACE FUNCTION membership.review_and_activate(
    p_admin UUID,
    p_request UUID,
    p_decision TEXT,
    p_reference TEXT,
    p_note TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_user UUID;
    v_status TEXT;
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    IF NOT EXISTS (
        SELECT 1 FROM finance.system_settings
        WHERE id=1 AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    IF membership.admin_review_join_request(
        p_admin,p_request,p_decision,p_reference,p_note
    ) IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;

    IF p_decision='approved' THEN

        SELECT user_id INTO STRICT v_user
        FROM membership.join_requests
        WHERE id=p_request;

        SELECT status INTO STRICT v_status
        FROM identity.users
        WHERE id=v_user
        FOR UPDATE;

        IF v_status='pending' THEN
            IF identity.admin_change_member_status(
                p_admin,v_user,'pending','approved',p_note
            ) IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'APPROVAL FAILED';
            END IF;
        ELSIF v_status<>'approved' THEN
            RAISE EXCEPTION 'INVALID MEMBER STATUS';
        END IF;

        IF identity.admin_change_member_status(
            p_admin,v_user,'approved','active',p_note
        ) IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'ACTIVATION FAILED';
        END IF;

    END IF;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION
membership.review_and_activate(UUID,UUID,TEXT,TEXT,TEXT)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
membership.review_and_activate(UUID,UUID,TEXT,TEXT,TEXT)
TO veltora_admin_auth;

COMMIT;
