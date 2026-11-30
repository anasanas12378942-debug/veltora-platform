BEGIN;

CREATE OR REPLACE FUNCTION identity.get_admin_login_context(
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
    AND u.role IN ('admin','super_admin')
    AND u.status = 'active'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION identity.get_admin_context(
    p_user_id UUID
)
RETURNS TABLE (
    id UUID,
    role TEXT,
    status TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT
        u.id,
        u.role,
        u.status
    FROM identity.users u
    WHERE u.id = p_user_id
    AND u.role IN ('admin','super_admin')
    AND u.status = 'active';
$$;

REVOKE ALL ON FUNCTION
identity.get_admin_login_context(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
identity.get_admin_context(UUID)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
identity.get_admin_login_context(TEXT)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
identity.get_admin_context(UUID)
TO veltora_app;

COMMIT;