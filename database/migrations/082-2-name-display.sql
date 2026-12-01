BEGIN;

CREATE OR REPLACE FUNCTION identity.admin_member_full_name(
    p_admin UUID,
    p_user UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN (
        SELECT full_name
        FROM identity.member_names
        WHERE user_id=p_user
    );

END;
$function$;

CREATE OR REPLACE FUNCTION finance.admin_named_task_preview(
    p_admin UUID,
    p_friday DATE,
    p_rate BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_preview JSONB;
    v_members JSONB;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    v_preview := finance.admin_preview_task_distribution(
        p_admin,p_friday,p_rate
    );

    SELECT COALESCE(
        jsonb_agg(
            m.value || jsonb_build_object(
                'fullName',n.full_name
            )
            ORDER BY m.ordinality
        ),
        '[]'::JSONB
    )
    INTO v_members
    FROM jsonb_array_elements(v_preview->'members')
        WITH ORDINALITY AS m(value,ordinality)
    LEFT JOIN identity.member_names n
        ON n.user_id=(m.value->>'memberId')::UUID;

    RETURN jsonb_set(
        v_preview,
        '{members}',
        v_members
    );

END;
$function$;

REVOKE ALL ON FUNCTION
identity.admin_member_full_name(UUID,UUID),
finance.admin_named_task_preview(UUID,DATE,BIGINT)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
identity.admin_member_full_name(UUID,UUID),
finance.admin_named_task_preview(UUID,DATE,BIGINT)
TO veltora_admin_auth;

COMMIT;