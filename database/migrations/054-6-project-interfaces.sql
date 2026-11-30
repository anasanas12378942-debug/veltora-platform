BEGIN;

CREATE OR REPLACE FUNCTION projects.admin_list_projects(
    p_admin UUID
)
RETURNS SETOF projects.real_estate
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY
    SELECT p.*
    FROM projects.real_estate p
    ORDER BY p.created_at DESC,p.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION projects.admin_list_financial_records(
    p_admin UUID
)
RETURNS SETOF projects.financial_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY
    SELECT r.*
    FROM projects.financial_records r
    ORDER BY
        CASE WHEN r.status='pending' THEN 0 ELSE 1 END,
        r.created_at DESC,r.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_list_weekly_reports(
    p_admin UUID
)
RETURNS SETOF finance.weekly_profit_reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY
    SELECT r.*
    FROM finance.weekly_profit_reports r
    ORDER BY r.period_end DESC
    LIMIT 52;

END;
$$;

REVOKE ALL ON FUNCTION
projects.admin_list_projects(UUID),
projects.admin_list_financial_records(UUID),
finance.admin_list_weekly_reports(UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
projects.admin_list_projects(UUID),
projects.admin_list_financial_records(UUID),
finance.admin_list_weekly_reports(UUID)
TO veltora_admin_auth;

COMMIT;