BEGIN;

CREATE OR REPLACE FUNCTION identity.admin_review_identity(
    p_admin UUID,
    p_member UUID,
    p_document UUID,
    p_decision TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    PERFORM 1
    FROM identity.users
    WHERE id = p_admin
      AND role = 'super_admin'
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    IF p_decision IS NULL OR
       p_decision NOT IN ('approved','rejected') THEN
        RAISE EXCEPTION 'INVALID DECISION';
    END IF;

    PERFORM 1
    FROM identity.users
    WHERE id = p_member
      AND role = 'member'
      AND status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'INVALID MEMBER';
    END IF;

    UPDATE identity.profiles
    SET identity_status = p_decision,
        reviewed_at = now(),
        reviewed_by = p_admin
    WHERE user_id = p_member
      AND identity_status = 'pending'
      AND identity_document_key = p_document;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DOCUMENT CHANGED OR ALREADY REVIEWED';
    END IF;

    INSERT INTO audit.events(
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES(
        p_admin,
        'identity_' || p_decision,
        'user',
        p_member,
        jsonb_build_object('decision',p_decision)
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION identity.admin_change_member_status(
    p_admin UUID,
    p_member UUID,
    p_expected_status TEXT,
    p_new_status TEXT,
    p_reason TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_old_status TEXT;
BEGIN

    PERFORM 1
    FROM identity.users
    WHERE id = p_admin
      AND role = 'super_admin'
      AND status = 'active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NULL OR
       length(trim(p_reason)) < 3 OR
       length(p_reason) > 500 THEN
        RAISE EXCEPTION 'INVALID REASON';
    END IF;

    SELECT status
    INTO v_old_status
    FROM identity.users
    WHERE id = p_member
      AND role = 'member'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'MEMBER NOT FOUND';
    END IF;

    IF v_old_status IS DISTINCT FROM p_expected_status THEN
        RAISE EXCEPTION 'MEMBER STATUS CHANGED';
    END IF;

    IF p_new_status IS NULL OR NOT (
        (v_old_status = 'pending' AND p_new_status = 'approved')
        OR
        (v_old_status = 'approved' AND p_new_status = 'active')
        OR
        (v_old_status = 'active' AND p_new_status = 'suspended')
        OR
        (v_old_status = 'suspended' AND p_new_status = 'active')
    ) THEN
        RAISE EXCEPTION 'INVALID STATUS TRANSITION';
    END IF;

    IF p_new_status IN ('approved','active') AND
       NOT EXISTS (
           SELECT 1
           FROM identity.profiles
           WHERE user_id = p_member
             AND identity_status = 'approved'
       ) THEN
        RAISE EXCEPTION 'IDENTITY APPROVAL REQUIRED';
    END IF;

    UPDATE identity.users
    SET status = p_new_status
    WHERE id = p_member;

    DELETE FROM security.sessions
    WHERE sess ->> 'userId' = p_member::text;

    INSERT INTO audit.events(
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES(
        p_admin,
        'member_status_changed',
        'user',
        p_member,
        jsonb_build_object(
            'previous_status',v_old_status,
            'new_status',p_new_status,
            'reason',trim(p_reason)
        )
    );

    RETURN TRUE;

END;
$$;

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
SET search_path = pg_catalog, pg_temp
AS $$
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
        p.identity_document_key,
        p.identity_status
    FROM identity.users u
    JOIN identity.profiles p
      ON p.user_id = u.id
    WHERE u.id = p_member
      AND u.role = 'member'
      AND u.status = 'pending'
      AND p.identity_status = 'pending'
      AND p.identity_document_key IS NOT NULL;

END;
$$;

REVOKE ALL ON FUNCTION
identity.admin_review_identity(UUID,UUID,UUID,TEXT)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.admin_change_member_status(UUID,UUID,TEXT,TEXT,TEXT)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.admin_identity_context(UUID,UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
identity.admin_review_identity(UUID,UUID,UUID,TEXT)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.admin_change_member_status(UUID,UUID,TEXT,TEXT,TEXT)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.admin_identity_context(UUID,UUID)
TO veltora_admin_auth;

COMMIT;