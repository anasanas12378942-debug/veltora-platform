BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_preview_task_distribution(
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
    v_result JSONB;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_friday IS NULL
       OR EXTRACT(ISODOW FROM p_friday)<>5
       OR p_friday >
          (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::DATE
       OR p_rate IS NULL
       OR p_rate NOT BETWEEN 0 AND 100000000 THEN
        RAISE EXCEPTION 'INVALID DISTRIBUTION INPUT';
    END IF;

    SELECT jsonb_build_object(
        'periodStart',p_friday-7,
        'periodEnd',p_friday-1,
        'pointValueCents',p_rate::TEXT,
        'totalPoints',COALESCE(SUM(t.total_points),0)::TEXT,
        'totalDistributionCents',
            COALESCE(SUM(t.total_points::NUMERIC*p_rate),0)::TEXT,
        'members',COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'memberId',t.member_id,
                    'completedTasks',t.completed_tasks,
                    'points',t.total_points,
                    'amountCents',
                        (t.total_points::NUMERIC*p_rate)::TEXT
                )
                ORDER BY t.total_points DESC,t.member_id
            ),
            '[]'::JSONB
        ),
        'realPayment',false
    )
    INTO v_result
    FROM finance.admin_weekly_task_points(
        p_admin,p_friday
    ) t;

    RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_preview_task_distribution(UUID,DATE,BIGINT)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_preview_task_distribution(UUID,DATE,BIGINT)
TO veltora_admin_auth;

COMMIT;