BEGIN;

CREATE UNIQUE INDEX users_email_lower_unique
ON identity.users(lower(email))
WHERE email IS NOT NULL;

CREATE OR REPLACE FUNCTION identity.register_member(
    p_email TEXT,
    p_phone TEXT,
    p_password_hash TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    IF (p_email IS NULL) = (p_phone IS NULL) THEN
        RAISE EXCEPTION 'INVALID CONTACT';
    END IF;

    IF p_password_hash IS NULL OR
       p_password_hash !~ '^scrypt-v1\$[a-f0-9]{64}\$[a-f0-9]{128}$'
    THEN
        RAISE EXCEPTION 'INVALID PASSWORD HASH';
    END IF;

    INSERT INTO identity.users (
        email,
        phone,
        password_hash,
        role,
        status
    )
    VALUES (
        lower(trim(p_email)),
        p_phone,
        p_password_hash,
        'member',
        'pending'
    )
    RETURNING id INTO v_id;

    INSERT INTO identity.profiles(user_id)
    VALUES(v_id);

    INSERT INTO audit.events(
        actor_id,
        action,
        entity_type,
        entity_id
    )
    VALUES(
        v_id,
        'member_registered',
        'user',
        v_id
    );

    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION identity.get_login_context(
    p_contact TEXT
)
RETURNS TABLE (
    id UUID,
    password_hash TEXT,
    role TEXT,
    status TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT
        u.id,
        u.password_hash,
        u.role,
        u.status
    FROM identity.users u
    WHERE (
        lower(u.email) = lower(trim(p_contact))
        OR u.phone = p_contact
    )
    AND u.status IN ('pending','approved','active')
    AND u.role = 'member'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION identity.get_member_context(
    p_user_id UUID
)
RETURNS TABLE (
    id UUID,
    role TEXT,
    status TEXT,
    language TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT
        u.id,
        u.role,
        u.status,
        u.language
    FROM identity.users u
    WHERE u.id = p_user_id
    AND u.role = 'member'
    AND u.status IN ('pending','approved','active');
$$;

REVOKE ALL ON FUNCTION
identity.register_member(TEXT,TEXT,TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
identity.get_login_context(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
identity.get_member_context(UUID)
FROM PUBLIC;

GRANT USAGE ON SCHEMA identity TO veltora_app;

GRANT EXECUTE ON FUNCTION
identity.register_member(TEXT,TEXT,TEXT)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
identity.get_login_context(TEXT)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
identity.get_member_context(UUID)
TO veltora_app;

COMMIT;