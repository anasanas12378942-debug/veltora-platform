BEGIN;

CREATE OR REPLACE FUNCTION projects.require_super_admin(
    p_admin UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM 1
    FROM identity.users
    WHERE id=p_admin
      AND role='super_admin'
      AND status='active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';
    END IF;

END;
$$;

CREATE OR REPLACE FUNCTION projects.admin_create_project(
    p_admin UUID,
    p_code TEXT,
    p_name_en TEXT,
    p_name_ar TEXT,
    p_description_en TEXT,
    p_description_ar TEXT,
    p_location TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_code IS NULL
       OR p_code !~ '^[A-Z0-9-]{3,30}$'
       OR COALESCE(char_length(p_name_en),0) NOT BETWEEN 3 AND 150
       OR COALESCE(char_length(p_name_ar),0) NOT BETWEEN 3 AND 150
       OR COALESCE(char_length(p_description_en),0) NOT BETWEEN 3 AND 5000
       OR COALESCE(char_length(p_description_ar),0) NOT BETWEEN 3 AND 5000
       OR COALESCE(char_length(p_location),0) NOT BETWEEN 3 AND 300 THEN

        RAISE EXCEPTION 'INVALID PROJECT DETAILS';

    END IF;

    INSERT INTO projects.real_estate(
        project_code,
        name_en,
        name_ar,
        description_en,
        description_ar,
        location,
        status
    )
    VALUES(
        p_code,
        p_name_en,
        p_name_ar,
        p_description_en,
        p_description_ar,
        p_location,
        'draft'
    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_admin,'project_created','project',v_id
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION projects.admin_publish_project(
    p_admin UUID,
    p_project UUID,
    p_reference TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF COALESCE(char_length(p_reference),0)
       NOT BETWEEN 3 AND 500 THEN

        RAISE EXCEPTION 'VERIFICATION REFERENCE REQUIRED';

    END IF;

    UPDATE projects.real_estate
    SET
        status='published',
        verification_reference=p_reference,
        verified_at=clock_timestamp(),
        updated_at=clock_timestamp()
    WHERE id=p_project
      AND status IN ('draft','review');

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_admin,'project_published','project',p_project
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION projects.admin_record_financial_event(
    p_admin UUID,
    p_project UUID,
    p_operation UUID,
    p_type TEXT,
    p_amount BIGINT,
    p_description TEXT,
    p_reference TEXT,
    p_date DATE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_type IS NULL
       OR p_type NOT IN ('revenue','expense')
       OR p_amount IS NULL
       OR p_amount<=0
       OR p_amount>1000000000000
       OR p_date IS NULL
       OR p_date>(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date THEN

        RAISE EXCEPTION 'INVALID FINANCIAL RECORD';

    END IF;

    PERFORM pg_advisory_xact_lock(54001);

    IF EXISTS(
        SELECT 1
        FROM finance.weekly_profit_reports
        WHERE p_date BETWEEN period_start AND period_end
          AND status IN ('draft','reviewed')
    ) THEN

        RAISE EXCEPTION 'ACCOUNTING PERIOD CLOSED';

    END IF;

    IF NOT EXISTS(
        SELECT 1
        FROM projects.real_estate
        WHERE id=p_project
          AND status IN ('published','completed')
    ) THEN

        RAISE EXCEPTION 'PROJECT NOT VERIFIED';

    END IF;

    INSERT INTO projects.financial_records(
        project_id,
        operation_key,
        record_type,
        amount_cents,
        description,
        document_reference,
        realized_date,
        created_by
    )
    VALUES(
        p_project,
        p_operation,
        p_type,
        p_amount,
        p_description,
        p_reference,
        p_date,
        p_admin
    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_admin,
        'project_financial_record_created',
        'financial_record',
        v_id
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION projects.admin_review_financial_event(
    p_admin UUID,
    p_record UUID,
    p_decision TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_decision IS NULL
       OR p_decision NOT IN ('verified','rejected') THEN

        RAISE EXCEPTION 'INVALID REVIEW DECISION';

    END IF;

    PERFORM pg_advisory_xact_lock(54001);

    UPDATE projects.financial_records r
    SET
        status=p_decision,
        reviewed_by=p_admin,
        reviewed_at=clock_timestamp()
    WHERE r.id=p_record
      AND r.status='pending'
      AND NOT EXISTS(
          SELECT 1
          FROM finance.weekly_profit_reports w
          WHERE r.realized_date
                BETWEEN w.period_start AND w.period_end
            AND w.status IN ('draft','reviewed')
      );

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        p_admin,
        'project_financial_record_reviewed',
        'financial_record',
        p_record,
        jsonb_build_object('decision',p_decision)
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_create_weekly_report(
    p_admin UUID,
    p_end DATE,
    p_distribution BIGINT,
    p_reference TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_revenue BIGINT;
    v_expense BIGINT;
    v_id UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_end IS NULL
       OR EXTRACT(ISODOW FROM p_end)<>5
       OR p_end>=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date
       OR p_distribution IS NULL
       OR p_distribution<0
       OR COALESCE(char_length(p_reference),0)
          NOT BETWEEN 3 AND 500 THEN

        RAISE EXCEPTION 'INVALID OR INCOMPLETE WEEKLY PERIOD';

    END IF;

    PERFORM pg_advisory_xact_lock(54001);

    IF EXISTS(
        SELECT 1
        FROM projects.financial_records
        WHERE realized_date BETWEEN p_end-6 AND p_end
          AND status='pending'
    ) THEN

        RAISE EXCEPTION 'PENDING FINANCIAL RECORDS';

    END IF;

    SELECT
        COALESCE(SUM(amount_cents)
            FILTER(WHERE record_type='revenue'),0),
        COALESCE(SUM(amount_cents)
            FILTER(WHERE record_type='expense'),0)

    INTO v_revenue,v_expense

    FROM projects.financial_records
    WHERE status='verified'
      AND realized_date BETWEEN p_end-6 AND p_end;

    IF p_distribution>GREATEST(v_revenue-v_expense,0) THEN

        RAISE EXCEPTION 'DISTRIBUTION EXCEEDS RECORDED PROFIT';

    END IF;

    INSERT INTO finance.weekly_profit_reports(
        period_start,
        period_end,
        revenue_cents,
        expense_cents,
        proposed_distribution_cents,
        document_reference,
        created_by
    )
    VALUES(
        p_end-6,
        p_end,
        v_revenue,
        v_expense,
        p_distribution,
        p_reference,
        p_admin
    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_admin,
        'weekly_profit_report_created',
        'weekly_profit_report',
        v_id
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_review_weekly_report(
    p_admin UUID,
    p_report UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    PERFORM pg_advisory_xact_lock(54001);

    UPDATE finance.weekly_profit_reports
    SET
        status='reviewed',
        reviewed_by=p_admin,
        reviewed_at=clock_timestamp()
    WHERE id=p_report
      AND status='draft';

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_admin,
        'weekly_profit_report_reviewed',
        'weekly_profit_report',
        p_report
    );

    RETURN TRUE;

END;
$$;

REVOKE ALL ON FUNCTION
projects.require_super_admin(UUID)
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
projects.admin_create_project(UUID,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT),
projects.admin_publish_project(UUID,UUID,TEXT),
projects.admin_record_financial_event(UUID,UUID,UUID,TEXT,BIGINT,TEXT,TEXT,DATE),
projects.admin_review_financial_event(UUID,UUID,TEXT),
finance.admin_create_weekly_report(UUID,DATE,BIGINT,TEXT),
finance.admin_review_weekly_report(UUID,UUID)
FROM PUBLIC,veltora_app;

GRANT USAGE ON SCHEMA projects,finance
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
projects.admin_create_project(UUID,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT),
projects.admin_publish_project(UUID,UUID,TEXT),
projects.admin_record_financial_event(UUID,UUID,UUID,TEXT,BIGINT,TEXT,TEXT,DATE),
projects.admin_review_financial_event(UUID,UUID,TEXT),
finance.admin_create_weekly_report(UUID,DATE,BIGINT,TEXT),
finance.admin_review_weekly_report(UUID,UUID)
TO veltora_admin_auth;

COMMIT;