BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_task_distribution_history(
    p_admin UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_result JSONB;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    SELECT COALESCE(
        jsonb_agg(
            to_jsonb(d)
            ORDER BY d.distribution_date DESC
        ),
        '[]'::JSONB
    )
    INTO v_result
    FROM (
        SELECT
            id,
            distribution_date,
            point_value_cents::TEXT,
            total_points::TEXT,
            total_amount_cents::TEXT,
            budget_cents::TEXT,
            source_reference,
            created_at
        FROM finance.weekly_task_distributions
        ORDER BY distribution_date DESC
        LIMIT 52
    ) d;

    RETURN v_result;

END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_task_distribution_history(UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_task_distribution_history(UUID)
TO veltora_admin_auth;

REVOKE EXECUTE ON FUNCTION
finance.admin_settle_test_weekly_report(UUID,UUID)
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE EXECUTE ON FUNCTION
finance.admin_prepare_weekly_distribution(
    UUID,DATE,BIGINT,TEXT
)
FROM PUBLIC,veltora_app,veltora_admin_auth;

COMMIT;