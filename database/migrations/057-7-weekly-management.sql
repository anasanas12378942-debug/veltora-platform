BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_prepare_weekly_distribution(
    p_admin UUID,
    p_end DATE,
    p_amount BIGINT,
    p_reference TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_report UUID;
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    IF NOT EXISTS(
        SELECT 1
        FROM finance.system_settings
        WHERE id=1
          AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    PERFORM pg_advisory_xact_lock(54001);

    v_report := finance.admin_create_weekly_report(
        p_admin,
        p_end,
        p_amount,
        p_reference
    );

    IF NOT finance.admin_review_weekly_report(
        p_admin,v_report
    ) THEN
        RAISE EXCEPTION 'WEEKLY REVIEW FAILED';
    END IF;

    RETURN v_report;
END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_weekly_distribution_history(
    p_admin UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    RETURN COALESCE(
        (
            SELECT jsonb_agg(
                to_jsonb(t)
                ORDER BY t.period_end DESC
            )
            FROM (
                SELECT
                    r.id AS report_id,
                    r.period_start,
                    r.period_end,
                    r.realized_profit_cents::TEXT
                        AS profit_cents,
                    r.proposed_distribution_cents::TEXT
                        AS proposed_cents,
                    COALESCE(s.amount_cents,0)::TEXT
                        AS distributed_cents,
                    r.status AS report_status,
                    CASE
                        WHEN s.id IS NOT NULL
                        THEN 'settled'
                        ELSE 'not_settled'
                    END AS settlement_status,
                    s.journal_id,
                    s.created_at AS settled_at,
                    false AS real_payment
                FROM finance.weekly_profit_reports r
                LEFT JOIN finance.weekly_settlements s
                  ON s.report_id=r.id
                ORDER BY r.period_end DESC
                LIMIT 100
            ) t
        ),
        '[]'::JSONB
    );
END;
$$;

CREATE OR REPLACE FUNCTION finance.prevent_settled_preview()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(54001);
    PERFORM pg_advisory_xact_lock(57501);

    IF EXISTS(
        SELECT 1
        FROM finance.weekly_settlements
        WHERE report_id=NEW.report_id
    ) THEN
        RAISE EXCEPTION 'WEEKLY DISTRIBUTION ALREADY SETTLED';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_settled_distribution_preview
BEFORE INSERT
ON finance.distribution_previews
FOR EACH ROW
EXECUTE FUNCTION finance.prevent_settled_preview();

REVOKE ALL ON FUNCTION
finance.admin_prepare_weekly_distribution(
    UUID,DATE,BIGINT,TEXT
)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
finance.admin_weekly_distribution_history(UUID)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
finance.prevent_settled_preview()
FROM PUBLIC,veltora_app,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
finance.admin_prepare_weekly_distribution(
    UUID,DATE,BIGINT,TEXT
)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
finance.admin_weekly_distribution_history(UUID)
TO veltora_admin_auth;

COMMIT;