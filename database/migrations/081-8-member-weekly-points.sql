BEGIN;

CREATE OR REPLACE FUNCTION tasks.member_weekly_points(
    p_user UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_today DATE;
    v_start DATE;
    v_points BIGINT;
    v_last JSONB;
BEGIN

    PERFORM communication.require_active_member(p_user);

    v_today :=
        (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::DATE;

    v_start := v_today -
        ((EXTRACT(ISODOW FROM v_today)::INTEGER+2)%7);

    SELECT COALESCE(SUM(demo_points),0)
    INTO v_points
    FROM tasks.completions
    WHERE user_id=p_user
      AND task_date>=v_start
      AND task_date<v_start+7;

    SELECT jsonb_build_object(
        'date',d.distribution_date,
        'points',m.points::TEXT,
        'pointValueCents',d.point_value_cents::TEXT,
        'amountCents',m.amount_cents::TEXT
    )
    INTO v_last
    FROM finance.weekly_task_distribution_members m
    JOIN finance.weekly_task_distributions d
      ON d.id=m.distribution_id
    WHERE m.user_id=p_user
    ORDER BY d.distribution_date DESC
    LIMIT 1;

    RETURN jsonb_build_object(
        'weeklyPoints',v_points::TEXT,
        'periodStart',v_start,
        'nextDistribution',v_start+7,
        'lastDistribution',v_last,
        'realPayment',false
    );

END;
$function$;

REVOKE ALL ON FUNCTION
tasks.member_weekly_points(UUID)
FROM PUBLIC,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
tasks.member_weekly_points(UUID)
TO veltora_app;

COMMIT;