BEGIN;

CREATE TABLE finance.weekly_settlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID NOT NULL UNIQUE
        REFERENCES finance.weekly_profit_reports(id),
    journal_id UUID NOT NULL UNIQUE
        REFERENCES finance.journal_entries(id),
    amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
    approved_by UUID NOT NULL REFERENCES identity.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER weekly_settlement_protection
BEFORE UPDATE OR DELETE
ON finance.weekly_settlements
FOR EACH ROW
EXECUTE FUNCTION finance.protect_distribution_history();

CREATE OR REPLACE FUNCTION finance.admin_settle_test_weekly_report(
    p_admin UUID,
    p_report UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_report finance.weekly_profit_reports%ROWTYPE;
    v_journal UUID;
    v_existing UUID;
    v_expense UUID;
    v_total NUMERIC;
    v_count BIGINT;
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
    PERFORM pg_advisory_xact_lock(57501);

    SELECT journal_id INTO v_existing
    FROM finance.weekly_settlements
    WHERE report_id=p_report;

    IF FOUND THEN
        RETURN v_existing;
    END IF;

    SELECT * INTO STRICT v_report
    FROM finance.weekly_profit_reports
    WHERE id=p_report
      AND status='reviewed'
    FOR UPDATE;

    IF v_report.proposed_distribution_cents<=0 THEN
        RAISE EXCEPTION 'INVALID DISTRIBUTION AMOUNT';
    END IF;

    SELECT COALESCE(SUM(l.amount_cents),0),COUNT(*)
    INTO v_total,v_count
    FROM finance.distribution_preview_lines l
    JOIN finance.distribution_previews p
      ON p.id=l.preview_id
    WHERE p.report_id=p_report
      AND l.amount_cents>0;

    IF v_count=0 OR v_total<=0 THEN
        RAISE EXCEPTION 'NO DISTRIBUTION ALLOCATIONS';
    END IF;

    IF v_total>v_report.proposed_distribution_cents
       OR v_total>GREATEST(v_report.realized_profit_cents,0) THEN
        RAISE EXCEPTION 'DISTRIBUTION LIMIT EXCEEDED';
    END IF;

    IF EXISTS(
        SELECT 1
        FROM finance.distribution_preview_lines l
        JOIN finance.distribution_previews p
          ON p.id=l.preview_id
        JOIN finance.investment_contracts c
          ON c.id=l.contract_id
        LEFT JOIN finance.accounts a
          ON a.user_id=c.user_id
         AND a.account_type='member_available'
        WHERE p.report_id=p_report
          AND l.amount_cents>0
          AND a.id IS NULL
    ) THEN
        RAISE EXCEPTION 'MEMBER ACCOUNT MISSING';
    END IF;

    SELECT id INTO STRICT v_expense
    FROM finance.accounts
    WHERE account_type='distribution_expense'
      AND user_id IS NULL;

    INSERT INTO finance.journal_entries(
        operation_key,
        operation_type,
        description,
        actor_id,
        status
    )
    VALUES(
        gen_random_uuid(),
        'distribution',
        'TEST WEEKLY DISTRIBUTION: '||v_report.period_end,
        p_admin,
        'draft'
    )
    RETURNING id INTO v_journal;

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    VALUES(
        v_journal,v_expense,v_total::BIGINT,0
    );

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    SELECT
        v_journal,
        a.id,
        0,
        SUM(l.amount_cents)::BIGINT
    FROM finance.distribution_preview_lines l
    JOIN finance.distribution_previews p
      ON p.id=l.preview_id
    JOIN finance.investment_contracts c
      ON c.id=l.contract_id
    JOIN finance.accounts a
      ON a.user_id=c.user_id
     AND a.account_type='member_available'
    WHERE p.report_id=p_report
      AND l.amount_cents>0
    GROUP BY a.id;

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_journal;

    INSERT INTO finance.weekly_settlements(
        report_id,journal_id,amount_cents,approved_by
    )
    VALUES(
        p_report,v_journal,v_total::BIGINT,p_admin
    );

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        p_admin,
        'test_weekly_distribution_posted',
        'weekly_profit_report',
        p_report,
        jsonb_build_object(
            'journalId',v_journal,
            'amountCents',v_total::TEXT,
            'realPayment',false,
            'referralFinancialEffect',false
        )
    );

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    SELECT DISTINCT
        c.user_id,
        'التوزيع الأسبوعي الاختباري',
        'تم تسجيل حصتك الاختبارية في الحساب.'
    FROM finance.distribution_preview_lines l
    JOIN finance.distribution_previews p
      ON p.id=l.preview_id
    JOIN finance.investment_contracts c
      ON c.id=l.contract_id
    WHERE p.report_id=p_report
      AND l.amount_cents>0;

    RETURN v_journal;

END;
$$;

REVOKE ALL ON TABLE finance.weekly_settlements
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.admin_settle_test_weekly_report(UUID,UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_settle_test_weekly_report(UUID,UUID)
TO veltora_admin_auth;

COMMIT;