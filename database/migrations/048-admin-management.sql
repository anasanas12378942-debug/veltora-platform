BEGIN;

CREATE OR REPLACE FUNCTION identity.admin_list_members(
    p_admin_id UUID,
    p_limit INTEGER DEFAULT 100,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    email TEXT,
    phone TEXT,
    status TEXT,
    identity_status TEXT,
    document_submitted BOOLEAN,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users a
        WHERE a.id = p_admin_id
        AND a.role = 'super_admin'
        AND a.status = 'active'
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        u.id,
        u.email,
        u.phone,
        u.status,
        p.identity_status,
        p.identity_document_key IS NOT NULL,
        u.created_at
    FROM identity.users u
    LEFT JOIN identity.profiles p
        ON p.user_id = u.id
    WHERE u.role = 'member'
    ORDER BY u.created_at DESC,u.id
    LIMIT LEAST(GREATEST(COALESCE(p_limit,100),1),100)
    OFFSET GREATEST(COALESCE(p_offset,0),0);

END;
$$;

CREATE OR REPLACE FUNCTION identity.admin_member_statistics(
    p_admin_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_result JSONB;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users a
        WHERE a.id = p_admin_id
        AND a.role = 'super_admin'
        AND a.status = 'active'
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object(
        'total',count(*),
        'pending',count(*) FILTER (
            WHERE u.status = 'pending'
        ),
        'approved',count(*) FILTER (
            WHERE u.status = 'approved'
        ),
        'active',count(*) FILTER (
            WHERE u.status = 'active'
        ),
        'suspended',count(*) FILTER (
            WHERE u.status = 'suspended'
        ),
        'closed',count(*) FILTER (
            WHERE u.status = 'closed'
        ),
        'identity_pending',count(*) FILTER (
            WHERE p.identity_status = 'pending'
            AND p.identity_document_key IS NOT NULL
        )
    )
    INTO v_result
    FROM identity.users u
    LEFT JOIN identity.profiles p
        ON p.user_id = u.id
    WHERE u.role = 'member';

    RETURN v_result;

END;
$$;

CREATE OR REPLACE FUNCTION identity.admin_recent_events(
    p_admin_id UUID
)
RETURNS TABLE (
    action TEXT,
    entity_type TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM identity.users a
        WHERE a.id = p_admin_id
        AND a.role = 'super_admin'
        AND a.status = 'active'
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        e.action,
        e.entity_type,
        e.created_at
    FROM audit.events e
    ORDER BY e.created_at DESC,e.id
    LIMIT 100;

END;
$$;

REVOKE ALL ON FUNCTION
identity.admin_list_members(UUID,INTEGER,INTEGER)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.admin_member_statistics(UUID)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.admin_recent_events(UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
identity.admin_list_members(UUID,INTEGER,INTEGER)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.admin_member_statistics(UUID)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.admin_recent_events(UUID)
TO veltora_admin_auth;

COMMIT;