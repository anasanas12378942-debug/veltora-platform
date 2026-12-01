BEGIN;

CREATE TABLE identity.member_names (
    user_id UUID PRIMARY KEY
        REFERENCES identity.users(id),

    full_name TEXT NOT NULL
        CHECK(
            char_length(full_name) BETWEEN 2 AND 100
            AND full_name=btrim(full_name)
            AND full_name !~ '[[:cntrl:]]'
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON identity.member_names
FROM PUBLIC,veltora_app,veltora_admin_auth;

CREATE OR REPLACE FUNCTION identity.register_named_member(
    p_email TEXT,
    p_phone TEXT,
    p_password_hash TEXT,
    p_invitation TEXT,
    p_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_id UUID;
    v_name TEXT;
BEGIN

    v_name := btrim(p_name);

    IF v_name IS NULL
       OR char_length(v_name) NOT BETWEEN 2 AND 100
       OR v_name ~ '[[:cntrl:]]' THEN

        RAISE EXCEPTION 'INVALID MEMBER NAME';

    END IF;

    v_id := community.register_with_invitation(
        p_email,
        p_phone,
        p_password_hash,
        p_invitation
    );

    INSERT INTO identity.member_names(
        user_id,full_name
    )
    VALUES(v_id,v_name);

    RETURN v_id;

END;
$function$;

CREATE OR REPLACE FUNCTION identity.member_full_name(
    p_user UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
BEGIN

    IF NOT EXISTS(
        SELECT 1 FROM identity.users
        WHERE id=p_user AND role='member'
          AND status IN ('pending','approved','active')
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED';
    END IF;

    RETURN (
        SELECT full_name
        FROM identity.member_names
        WHERE user_id=p_user
    );

END;
$function$;

REVOKE ALL ON FUNCTION
identity.register_named_member(TEXT,TEXT,TEXT,TEXT,TEXT),
identity.member_full_name(UUID)
FROM PUBLIC,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.register_named_member(TEXT,TEXT,TEXT,TEXT,TEXT),
identity.member_full_name(UUID)
TO veltora_app;

COMMIT;