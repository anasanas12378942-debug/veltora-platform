BEGIN;

ALTER TABLE finance.weekly_task_distributions
ADD COLUMN budget_cents BIGINT NOT NULL
    CHECK(budget_cents>=0),
ADD COLUMN source_reference TEXT NOT NULL,
ADD CONSTRAINT weekly_task_budget_limit
    CHECK(total_amount_cents<=budget_cents);

CREATE OR REPLACE FUNCTION finance.admin_approve_task_distribution(
    p_admin UUID,
    p_friday DATE,
    p_rate BIGINT,
    p_budget BIGINT,
    p_reference TEXT,
    p_expected_points BIGINT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_id UUID;
    v_journal UUID;
    v_expense UUID;
    v_points BIGINT;
    v_amount BIGINT;
    v_profit NUMERIC;
    v_preview JSONB;
    v_existing finance.weekly_task_distributions%ROWTYPE;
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

    IF p_friday IS NULL
       OR EXTRACT(ISODOW FROM p_friday)<>5
       OR p_friday>
          (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::DATE
       OR p_rate IS NULL
       OR p_rate NOT BETWEEN 0 AND 100000000
       OR p_budget IS NULL
       OR p_budget<0
       OR p_expected_points IS NULL
       OR COALESCE(length(trim(p_reference)),0)
          NOT BETWEEN 3 AND 500 THEN
        RAISE EXCEPTION 'INVALID DISTRIBUTION';
    END IF;

    PERFORM pg_advisory_xact_lock(54001);
    PERFORM pg_advisory_xact_lock(57501);

    SELECT *
    INTO v_existing
    FROM finance.weekly_task_distributions
    WHERE distribution_date=p_friday;

    IF FOUND THEN

        IF v_existing.point_value_cents=p_rate
           AND v_existing.budget_cents=p_budget
           AND v_existing.total_points=p_expected_points
           AND v_existing.source_reference=trim(p_reference) THEN
            RETURN v_existing.id;
        END IF;

        RAISE EXCEPTION 'WEEK ALREADY DISTRIBUTED';
    END IF;

    IF EXISTS(
        SELECT 1
        FROM finance.weekly_settlements s
        JOIN finance.weekly_profit_reports r
          ON r.id=s.report_id
        WHERE r.period_start<=p_friday-1
          AND r.period_end>=p_friday-7
    ) THEN
        RAISE EXCEPTION 'OVERLAPPING DISTRIBUTION';
    END IF;

    IF EXISTS(
        SELECT 1
        FROM projects.financial_records
        WHERE status='pending'
          AND realized_date>=p_friday-7
          AND realized_date<p_friday
    ) THEN
        RAISE EXCEPTION 'PENDING FINANCIAL RECORDS';
    END IF;

    SELECT
        COALESCE(SUM(amount_cents)
            FILTER(WHERE record_type='revenue'),0)
        -
        COALESCE(SUM(amount_cents)
            FILTER(WHERE record_type='expense'),0)
    INTO v_profit
    FROM projects.financial_records
    WHERE status='verified'
      AND realized_date>=p_friday-7
      AND realized_date<p_friday;

    IF p_budget>GREATEST(v_profit,0) THEN
        RAISE EXCEPTION 'BUDGET EXCEEDS VERIFIED PROFIT';
    END IF;

    v_preview := finance.admin_preview_task_distribution(
        p_admin,p_friday,p_rate
    );

    v_points := (v_preview->>'totalPoints')::BIGINT;

    IF v_points<>p_expected_points THEN
        RAISE EXCEPTION 'PREVIEW CHANGED';
    END IF;

    IF v_points<=0 THEN
        RAISE EXCEPTION 'NO COMPLETED TASKS';
    END IF;

    IF v_points::NUMERIC*p_rate>p_budget THEN
        RAISE EXCEPTION 'DISTRIBUTION EXCEEDS BUDGET';
    END IF;

    v_amount := v_points*p_rate;

    INSERT INTO finance.weekly_task_distributions(
        distribution_date,
        point_value_cents,
        total_points,
        total_amount_cents,
        approved_by,
        budget_cents,
        source_reference
    )
    VALUES(
        p_friday,p_rate,v_points,v_amount,
        p_admin,p_budget,trim(p_reference)
    )
    RETURNING id INTO v_id;

    INSERT INTO finance.weekly_task_distribution_members(
        distribution_id,user_id,points,amount_cents
    )
    SELECT
        v_id,
        (m->>'memberId')::UUID,
        (m->>'points')::BIGINT,
        (m->>'amountCents')::BIGINT
    FROM jsonb_array_elements(v_preview->'members') m
    WHERE (m->>'points')::BIGINT>0;

    IF v_amount>0 THEN

        IF EXISTS(
            SELECT 1
            FROM finance.weekly_task_distribution_members d
            LEFT JOIN finance.accounts a
              ON a.user_id=d.user_id
             AND a.account_type='member_available'
             AND a.currency='USD'
            WHERE d.distribution_id=v_id
              AND a.id IS NULL
        ) THEN
            RAISE EXCEPTION 'MEMBER ACCOUNT MISSING';
        END IF;

        SELECT id INTO STRICT v_expense
        FROM finance.accounts
        WHERE account_type='distribution_expense'
          AND user_id IS NULL
          AND currency='USD';

        INSERT INTO finance.journal_entries(
            operation_key,
            operation_type,
            description,
            actor_id,
            status
        )
        VALUES(
            v_id,
            'distribution',
            'TEST WEEKLY TASK DISTRIBUTION: '||p_friday,
            p_admin,
            'draft'
        )
        RETURNING id INTO v_journal;

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES(v_journal,v_expense,v_amount,0);

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        SELECT
            v_journal,
            a.id,
            0,
            d.amount_cents
        FROM finance.weekly_task_distribution_members d
        JOIN finance.accounts a
          ON a.user_id=d.user_id
         AND a.account_type='member_available'
         AND a.currency='USD'
        WHERE d.distribution_id=v_id
          AND d.amount_cents>0;

        UPDATE finance.journal_entries
        SET status='posted'
        WHERE id=v_journal;

        UPDATE finance.weekly_task_distributions
        SET journal_id=v_journal
        WHERE id=v_id;

    END IF;

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    SELECT
        user_id,
        'Weekly task distribution',
        'Test balance credited: USD '||
        (amount_cents::NUMERIC/100)::NUMERIC(20,2)
    FROM finance.weekly_task_distribution_members
    WHERE distribution_id=v_id;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        p_admin,
        'test_weekly_task_distribution',
        'weekly_task_distribution',
        v_id,
        jsonb_build_object(
            'points',v_points,
            'pointValueCents',p_rate,
            'amountCents',v_amount,
            'budgetCents',p_budget,
            'realPayment',false
        )
    );

    RETURN v_id;

END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_approve_task_distribution(
    UUID,DATE,BIGINT,BIGINT,TEXT,BIGINT
)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_approve_task_distribution(
    UUID,DATE,BIGINT,BIGINT,TEXT,BIGINT
)
TO veltora_admin_auth;

COMMIT;