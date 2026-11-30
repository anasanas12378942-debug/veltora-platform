BEGIN;

CREATE OR REPLACE FUNCTION identity.admin_identity_context(
    p_admin UUID,
    p_member UUID
)
RETURNS TABLE(
    member_id UUID,
    document_id UUID,
    identity_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','pg_temp'
AS $function$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users
        WHERE id = p_admin
          AND role = 'super_admin'
          AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        u.id,
        p.identity_document_key::UUID,
        p.identity_status::TEXT
    FROM identity.users u
    JOIN identity.profiles p
      ON p.user_id = u.id
    WHERE u.id = p_member
      AND u.role = 'member'
      AND u.status = 'pending'
      AND p.identity_status = 'pending'
      AND p.identity_document_key IS NOT NULL;

END;
$function$;

DO $$
DECLARE
    v_admin UUID;
    v_member UUID;
    v_count INTEGER;
BEGIN

    SELECT id INTO STRICT v_admin
    FROM identity.users
    WHERE role = 'super_admin'
      AND status = 'active'
    LIMIT 1;

    SELECT u.id INTO v_member
    FROM identity.users u
    JOIN identity.profiles p
      ON p.user_id = u.id
    WHERE u.role = 'member'
      AND u.status = 'pending'
      AND p.identity_status = 'pending'
      AND p.identity_document_key IS NOT NULL
    LIMIT 1;

    IF v_member IS NOT NULL THEN

        SELECT count(*) INTO v_count
        FROM identity.admin_identity_context(
            v_admin,v_member
        );

        IF v_count <> 1 THEN
            RAISE EXCEPTION 'IDENTITY CONTEXT TEST FAILED';
        END IF;

        RAISE NOTICE 'PASSED: Identity document context';

    ELSE
        RAISE NOTICE 'No pending document available for test';
    END IF;

END;
$$;

COMMIT;