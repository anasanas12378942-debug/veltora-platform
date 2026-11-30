BEGIN;

CREATE UNIQUE INDEX profiles_identity_document_unique
ON identity.profiles(identity_document_key)
WHERE identity_document_key IS NOT NULL;

CREATE OR REPLACE FUNCTION identity.submit_identity_document(
    p_user_id UUID,
    p_document_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_status TEXT;
    v_identity_status TEXT;
BEGIN

    IF p_user_id IS NULL OR p_document_id IS NULL THEN
        RAISE EXCEPTION 'INVALID DOCUMENT REQUEST';
    END IF;

    SELECT u.status
    INTO v_status
    FROM identity.users u
    WHERE u.id = p_user_id
    AND u.role = 'member'
    FOR UPDATE;

    IF NOT FOUND OR v_status <> 'pending' THEN
        RAISE EXCEPTION 'ACCOUNT NOT ELIGIBLE';
    END IF;

    SELECT p.identity_status
    INTO v_identity_status
    FROM identity.profiles p
    WHERE p.user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROFILE NOT FOUND';
    END IF;

    IF v_identity_status = 'approved' THEN
        RAISE EXCEPTION 'IDENTITY ALREADY APPROVED';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM identity.profiles p
        WHERE p.user_id = p_user_id
        AND p.identity_document_key IS NOT NULL
        AND p.identity_status = 'pending'
    ) THEN
        RAISE EXCEPTION 'DOCUMENT ALREADY UNDER REVIEW';
    END IF;

    UPDATE identity.profiles
    SET
        identity_document_key = p_document_id::text,
        identity_status = 'pending',
        reviewed_at = NULL,
        reviewed_by = NULL
    WHERE user_id = p_user_id;

    INSERT INTO audit.events (
        actor_id,
        action,
        entity_type,
        entity_id
    )
    VALUES (
        p_user_id,
        'identity_document_submitted',
        'identity_document',
        p_document_id
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION identity.get_identity_status(
    p_user_id UUID
)
RETURNS TABLE (
    identity_status TEXT,
    document_submitted BOOLEAN,
    reviewed_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT
        p.identity_status,
        p.identity_document_key IS NOT NULL,
        p.reviewed_at
    FROM identity.profiles p
    JOIN identity.users u
        ON u.id = p.user_id
    WHERE p.user_id = p_user_id
    AND u.role = 'member'
    AND u.status IN ('pending','approved','active');
$$;

REVOKE ALL ON FUNCTION
identity.submit_identity_document(UUID,UUID)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
identity.get_identity_status(UUID)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
identity.submit_identity_document(UUID,UUID)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
identity.get_identity_status(UUID)
TO veltora_app;

COMMIT;