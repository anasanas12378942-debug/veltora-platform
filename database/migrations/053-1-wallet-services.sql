BEGIN;

CREATE OR REPLACE FUNCTION finance.member_wallet_history(
    p_user UUID
)
RETURNS TABLE(
    journal_id UUID,
    operation_type TEXT,
    account_type TEXT,
    amount_cents BIGINT,
    posted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN QUERY

    SELECT
        j.id,
        j.operation_type,
        a.account_type,
        (l.credit_cents-l.debit_cents),
        j.posted_at

    FROM finance.journal_entries j

    JOIN finance.journal_lines l
      ON l.journal_id=j.id

    JOIN finance.accounts a
      ON a.id=l.account_id

    WHERE a.user_id=p_user
      AND j.status='posted'

    ORDER BY j.posted_at DESC,l.id

    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_financial_summary(
    p_admin UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_result JSONB;
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=p_admin
          AND role='super_admin'
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    SELECT jsonb_build_object(

        'cashCents',COALESCE(
            SUM(finance.account_balance(id))
            FILTER(WHERE account_type='cash'),0
        )::TEXT,

        'availableCents',COALESCE(
            SUM(finance.account_balance(id))
            FILTER(WHERE account_type='member_available'),0
        )::TEXT,

        'reservedCents',COALESCE(
            SUM(finance.account_balance(id))
            FILTER(WHERE account_type='member_reserved'),0
        )::TEXT,

        'membershipRevenueCents',COALESCE(
            SUM(finance.account_balance(id))
            FILTER(WHERE account_type='membership_revenue'),0
        )::TEXT,

        'distributionExpenseCents',COALESCE(
            SUM(finance.account_balance(id))
            FILTER(WHERE account_type='distribution_expense'),0
        )::TEXT,

        'postedJournals',(
            SELECT COUNT(*)
            FROM finance.journal_entries
            WHERE status='posted'
        ),

        'realPaymentsEnabled',FALSE

    )
    INTO v_result
    FROM finance.accounts;

    RETURN v_result;

END;
$$;

REVOKE ALL ON FUNCTION
finance.member_wallet_history(UUID)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.admin_financial_summary(UUID)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
finance.member_wallet_history(UUID)
TO veltora_app;

GRANT USAGE ON SCHEMA finance
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
finance.admin_financial_summary(UUID)
TO veltora_admin_auth;

COMMIT;