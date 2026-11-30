BEGIN;

CREATE TABLE identity.admin_mfa_methods (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    encrypted_secret BYTEA NOT NULL,

    encryption_key_version INTEGER NOT NULL DEFAULT 1,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','active','revoked')),

    last_accepted_step BIGINT
        CHECK (last_accepted_step >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    verified_at TIMESTAMPTZ,

    last_used_at TIMESTAMPTZ,

    revoked_at TIMESTAMPTZ,

    CHECK (octet_length(encrypted_secret) = 61),

    CHECK (get_byte(encrypted_secret,0) = 1),

    CHECK (encryption_key_version = 1),

    CHECK (
        status <> 'active'
        OR (
            verified_at IS NOT NULL
            AND last_accepted_step IS NOT NULL
        )
    ),

    CHECK (
        (status = 'revoked')
        = (revoked_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX admin_mfa_current_method
ON identity.admin_mfa_methods(user_id)
WHERE status IN ('pending','active');

CREATE OR REPLACE FUNCTION identity.create_admin_mfa(
    p_user_id UUID,
    p_method_id UUID,
    p_encrypted_secret BYTEA
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    PERFORM 1
    FROM identity.users u
    WHERE u.id = p_user_id
    AND u.role IN ('admin','super_admin')
    AND u.status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM identity.admin_mfa_methods m
        WHERE m.user_id = p_user_id
        AND m.status IN ('pending','active')
    ) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO identity.admin_mfa_methods (
        id,
        user_id,
        encrypted_secret
    )
    VALUES (
        p_method_id,
        p_user_id,
        p_encrypted_secret
    );

    INSERT INTO audit.events (
        actor_id,
        action,
        entity_type,
        entity_id
    )
    VALUES (
        p_user_id,
        'admin_mfa_enrollment_started',
        'admin_mfa',
        p_method_id
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION identity.get_admin_mfa_context(
    p_user_id UUID
)
RETURNS TABLE (
    method_id UUID,
    encrypted_secret BYTEA,
    status TEXT,
    last_accepted_step BIGINT,
    encryption_key_version INTEGER
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT
        m.id,
        m.encrypted_secret,
        m.status,
        m.last_accepted_step,
        m.encryption_key_version
    FROM identity.admin_mfa_methods m
    JOIN identity.users u
        ON u.id = m.user_id
    WHERE m.user_id = p_user_id
    AND m.status IN ('pending','active')
    AND u.role IN ('admin','super_admin')
    AND u.status = 'active';
$$;

CREATE OR REPLACE FUNCTION identity.accept_admin_mfa_step(
    p_user_id UUID,
    p_method_id UUID,
    p_step BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_current_step BIGINT;
    v_previous_status TEXT;
BEGIN

    v_current_step :=
        floor(
            extract(epoch FROM clock_timestamp()) / 30
        )::bigint;

    IF p_step IS NULL
       OR p_step < 0
       OR p_step < v_current_step - 1
       OR p_step > v_current_step + 1
    THEN
        RETURN FALSE;
    END IF;

    PERFORM 1
    FROM identity.users u
    WHERE u.id = p_user_id
    AND u.role IN ('admin','super_admin')
    AND u.status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    SELECT m.status
    INTO v_previous_status
    FROM identity.admin_mfa_methods m
    WHERE m.id = p_method_id
    AND m.user_id = p_user_id
    AND m.status IN ('pending','active')
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    UPDATE identity.admin_mfa_methods
    SET
        status = 'active',
        verified_at = COALESCE(verified_at,now()),
        last_accepted_step = p_step,
        last_used_at = now()
    WHERE id = p_method_id
    AND user_id = p_user_id
    AND status IN ('pending','active')
    AND (
        last_accepted_step IS NULL
        OR last_accepted_step < p_step
    );

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events (
        actor_id,
        action,
        entity_type,
        entity_id
    )
    VALUES (
        p_user_id,
        CASE
            WHEN v_previous_status = 'pending'
            THEN 'admin_mfa_activated'
            ELSE 'admin_mfa_verified'
        END,
        'admin_mfa',
        p_method_id
    );

    RETURN TRUE;

END;
$$;

REVOKE ALL ON TABLE
identity.admin_mfa_methods
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.create_admin_mfa(UUID,UUID,BYTEA)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.get_admin_mfa_context(UUID)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.accept_admin_mfa_step(UUID,UUID,BIGINT)
FROM PUBLIC,veltora_app;

COMMIT;