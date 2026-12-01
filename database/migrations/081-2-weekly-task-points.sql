BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_weekly_task_points(
    p_admin UUID,
    p_friday DATE
)
RETURNS TABLE(
    member_id UUID,
    completed_tasks BIGINT,
    total_points BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_friday IS NULL
       OR EXTRACT(ISODOW FROM p_friday) <> 5 THEN
        RAISE EXCEPTION 'FRIDAY REQUIRED';
    END IF;

    RETURN QUERY
    SELECT
        u.id,
        COUNT(c.user_id)::BIGINT,
        COALESCE(SUM(c.demo_points),0)::BIGINT

    FROM identity.users u

    LEFT JOIN tasks.completions c
        ON c.user_id=u.id
       AND c.task_date >= p_friday-7
       AND c.task_date < p_friday

    WHERE u.role='member'

    GROUP BY u.id,u.status

    HAVING u.status='active'
        OR COUNT(c.user_id)>0

    ORDER BY COALESCE(SUM(c.demo_points),0) DESC,
             u.id;

END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_weekly_task_points(UUID,DATE)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_weekly_task_points(UUID,DATE)
TO veltora_admin_auth;

COMMIT;