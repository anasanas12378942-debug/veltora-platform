BEGIN;

CREATE TABLE finance.investment_contracts (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    project_id UUID NOT NULL
        REFERENCES projects.real_estate(id),

    policy_id UUID NOT NULL
        REFERENCES finance.policy_versions(id),

    contract_reference TEXT NOT NULL UNIQUE
        CHECK(contract_reference ~ '^TEST-[A-Za-z0-9_-]{6,190}$'),

    capital_cents BIGINT NOT NULL
        CHECK(capital_cents BETWEEN 1 AND 1000000000000),

    profit_share_bps INTEGER NOT NULL
        CHECK(profit_share_bps BETWEEN 1 AND 10000),

    effective_from DATE NOT NULL,

    effective_until DATE,

    created_by UUID NOT NULL
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(
        effective_until IS NULL
        OR effective_until>=effective_from
    )

);

CREATE INDEX investment_contract_member_idx

ON finance.investment_contracts(user_id);

CREATE INDEX investment_contract_project_idx

ON finance.investment_contracts(project_id,effective_from);

CREATE TABLE finance.distribution_previews (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    report_id UUID NOT NULL
        REFERENCES finance.weekly_profit_reports(id),

    project_id UUID NOT NULL
        REFERENCES projects.real_estate(id),

    eligible_profit_cents BIGINT NOT NULL
        CHECK(eligible_profit_cents>=0),

    distribution_budget_cents BIGINT NOT NULL
        CHECK(distribution_budget_cents>=0),

    accounting_reference TEXT NOT NULL UNIQUE
        CHECK(accounting_reference ~ '^TEST-[A-Za-z0-9_-]{6,190}$'),

    created_by UUID NOT NULL
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE(report_id,project_id),

    CHECK(
        distribution_budget_cents<=eligible_profit_cents
    )

);

CREATE TABLE finance.distribution_preview_lines (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    preview_id UUID NOT NULL
        REFERENCES finance.distribution_previews(id),

    contract_id UUID NOT NULL
        REFERENCES finance.investment_contracts(id),

    amount_cents BIGINT NOT NULL
        CHECK(amount_cents>=0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE(preview_id,contract_id)

);

CREATE OR REPLACE FUNCTION finance.protect_distribution_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    RAISE EXCEPTION 'DISTRIBUTION HISTORY IS IMMUTABLE';

END;
$$;

CREATE TRIGGER investment_contract_protection

BEFORE UPDATE OR DELETE
ON finance.investment_contracts

FOR EACH ROW

EXECUTE FUNCTION finance.protect_distribution_history();

CREATE TRIGGER distribution_preview_protection

BEFORE UPDATE OR DELETE
ON finance.distribution_previews

FOR EACH ROW

EXECUTE FUNCTION finance.protect_distribution_history();

CREATE TRIGGER distribution_line_protection

BEFORE UPDATE OR DELETE
ON finance.distribution_preview_lines

FOR EACH ROW

EXECUTE FUNCTION finance.protect_distribution_history();

CREATE OR REPLACE FUNCTION finance.admin_create_test_contract(

    p_admin UUID,
    p_user UUID,
    p_project UUID,
    p_reference TEXT,
    p_capital BIGINT,
    p_share INTEGER,
    p_start DATE,
    p_end DATE

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_id UUID;
    v_policy UUID;
    v_total BIGINT;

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

    IF p_reference IS NULL
       OR p_reference !~ '^TEST-[A-Za-z0-9_-]{6,190}$'
       OR p_capital IS NULL
       OR p_capital NOT BETWEEN 1 AND 1000000000000
       OR p_share IS NULL
       OR p_share NOT BETWEEN 1 AND 10000
       OR p_start IS NULL
       OR (p_end IS NOT NULL AND p_end<p_start) THEN

        RAISE EXCEPTION 'INVALID CONTRACT';

    END IF;

    PERFORM communication.require_active_member(p_user);

    PERFORM pg_advisory_xact_lock(57501);

    IF NOT EXISTS(

        SELECT 1

        FROM projects.real_estate

        WHERE id=p_project
          AND status='published'
          AND verified_at IS NOT NULL
          AND verification_reference IS NOT NULL

    ) THEN

        RAISE EXCEPTION 'VERIFIED PROJECT REQUIRED';

    END IF;

    IF EXISTS(

        SELECT 1

        FROM finance.weekly_profit_reports

        WHERE status IN ('draft','reviewed')
          AND period_end>=p_start

    ) THEN

        RAISE EXCEPTION 'CONTRACT PERIOD ALREADY CLOSED';

    END IF;

    SELECT COALESCE(SUM(profit_share_bps),0)

    INTO v_total

    FROM finance.investment_contracts

    WHERE project_id=p_project

      AND effective_from<=COALESCE(
          p_end,'infinity'::DATE
      )

      AND COALESCE(
          effective_until,'infinity'::DATE
      )>=p_start;

    IF v_total+p_share>10000 THEN

        RAISE EXCEPTION 'PROJECT SHARE LIMIT EXCEEDED';

    END IF;

    SELECT policy_id

    INTO STRICT v_policy

    FROM finance.active_policy

    WHERE id=1;

    INSERT INTO finance.investment_contracts(

        user_id,
        project_id,
        policy_id,
        contract_reference,
        capital_cents,
        profit_share_bps,
        effective_from,
        effective_until,
        created_by

    )
    VALUES(

        p_user,
        p_project,
        v_policy,
        p_reference,
        p_capital,
        p_share,
        p_start,
        p_end,
        p_admin

    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'test_contract_created',
        'investment_contract',
        v_id,
        jsonb_build_object(
            'realPayment',false,
            'financialSettlement',false
        )

    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_create_distribution_preview(

    p_admin UUID,
    p_report UUID,
    p_project UUID,
    p_eligible_profit BIGINT,
    p_budget BIGINT,
    p_reference TEXT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_id UUID;

    v_report finance.weekly_profit_reports%ROWTYPE;

    v_project_result NUMERIC;

    v_used NUMERIC;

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

    IF p_eligible_profit IS NULL
       OR p_eligible_profit<0
       OR p_budget IS NULL
       OR p_budget<0
       OR p_budget>p_eligible_profit
       OR p_reference IS NULL
       OR p_reference !~ '^TEST-[A-Za-z0-9_-]{6,190}$' THEN

        RAISE EXCEPTION 'INVALID DISTRIBUTION PREVIEW';

    END IF;

    PERFORM pg_advisory_xact_lock(54001);
    PERFORM pg_advisory_xact_lock(57501);

    SELECT *

    INTO STRICT v_report

    FROM finance.weekly_profit_reports

    WHERE id=p_report
      AND status='reviewed';

    SELECT COALESCE(SUM(

        CASE

            WHEN record_type='revenue'
            THEN amount_cents::NUMERIC

            ELSE -amount_cents::NUMERIC

        END

    ),0)

    INTO v_project_result

    FROM projects.financial_records

    WHERE project_id=p_project
      AND status='verified'
      AND realized_date BETWEEN
          v_report.period_start
          AND v_report.period_end;

    IF p_eligible_profit>
       GREATEST(v_project_result,0) THEN

        RAISE EXCEPTION 'PROJECT PROFIT LIMIT EXCEEDED';

    END IF;

    SELECT COALESCE(SUM(distribution_budget_cents),0)

    INTO v_used

    FROM finance.distribution_previews

    WHERE report_id=p_report;

    IF v_used+p_budget>
       v_report.proposed_distribution_cents THEN

        RAISE EXCEPTION 'WEEKLY DISTRIBUTION LIMIT EXCEEDED';

    END IF;

    INSERT INTO finance.distribution_previews(

        report_id,
        project_id,
        eligible_profit_cents,
        distribution_budget_cents,
        accounting_reference,
        created_by

    )
    VALUES(

        p_report,
        p_project,
        p_eligible_profit,
        p_budget,
        p_reference,
        p_admin

    )
    RETURNING id INTO v_id;

    INSERT INTO finance.distribution_preview_lines(

        preview_id,
        contract_id,
        amount_cents

    )

    SELECT

        v_id,

        c.id,

        floor(
            p_budget::NUMERIC
            *c.profit_share_bps
            /10000
        )::BIGINT

    FROM finance.investment_contracts c

    WHERE c.project_id=p_project

      AND c.effective_from<=v_report.period_start

      AND (

          c.effective_until IS NULL

          OR c.effective_until>=v_report.period_end

      );

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'test_distribution_preview_created',
        'distribution_preview',
        v_id,
        jsonb_build_object(

            'reportId',p_report,
            'projectId',p_project,
            'budgetCents',p_budget::TEXT,
            'settlementEnabled',false

        )

    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_distribution_previews(

    p_admin UUID

)
RETURNS TABLE(

    preview_id UUID,
    report_id UUID,
    project_id UUID,
    budget_cents BIGINT,
    allocated_cents NUMERIC,
    unallocated_cents NUMERIC,
    contract_count BIGINT,
    created_at TIMESTAMPTZ

)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY

    SELECT

        p.id,
        p.report_id,
        p.project_id,
        p.distribution_budget_cents,

        COALESCE(SUM(l.amount_cents),0),

        p.distribution_budget_cents::NUMERIC
        -COALESCE(SUM(l.amount_cents),0),

        COUNT(l.id),

        p.created_at

    FROM finance.distribution_previews p

    LEFT JOIN finance.distribution_preview_lines l

      ON l.preview_id=p.id

    GROUP BY p.id

    ORDER BY p.created_at DESC,p.id

    LIMIT 100;

END;
$$;

REVOKE ALL ON TABLE

finance.investment_contracts,
finance.distribution_previews,
finance.distribution_preview_lines

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.protect_distribution_history()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.admin_create_test_contract(
    UUID,UUID,UUID,TEXT,BIGINT,INTEGER,DATE,DATE
),

finance.admin_create_distribution_preview(
    UUID,UUID,UUID,BIGINT,BIGINT,TEXT
),

finance.admin_distribution_previews(UUID)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

finance.admin_create_test_contract(
    UUID,UUID,UUID,TEXT,BIGINT,INTEGER,DATE,DATE
),

finance.admin_create_distribution_preview(
    UUID,UUID,UUID,BIGINT,BIGINT,TEXT
),

finance.admin_distribution_previews(UUID)

TO veltora_admin_auth;

COMMIT;