BEGIN;

CREATE OR REPLACE FUNCTION finance.prevent_settled_preview_line()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_report UUID;
BEGIN
    PERFORM pg_advisory_xact_lock(54001);
    PERFORM pg_advisory_xact_lock(57501);

    SELECT report_id
    INTO STRICT v_report
    FROM finance.distribution_previews
    WHERE id=NEW.preview_id;

    IF EXISTS(
        SELECT 1
        FROM finance.weekly_settlements
        WHERE report_id=v_report
    ) THEN
        RAISE EXCEPTION 'SETTLED DISTRIBUTION IS IMMUTABLE';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_settled_preview_line
ON finance.distribution_preview_lines;

CREATE TRIGGER prevent_settled_preview_line
BEFORE INSERT
ON finance.distribution_preview_lines
FOR EACH ROW
EXECUTE FUNCTION finance.prevent_settled_preview_line();

CREATE OR REPLACE FUNCTION finance.admin_accounting_health(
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
    PERFORM projects.require_super_admin(p_admin);

    SELECT jsonb_build_object(
        'realPaymentsEnabled',
        (
            SELECT real_payments_enabled
            FROM finance.system_settings
            WHERE id=1
        ),

        'accounts',
        (
            SELECT COUNT(*)
            FROM finance.accounts
        ),

        'postedJournals',
        (
            SELECT COUNT(*)
            FROM finance.journal_entries
            WHERE status='posted'
        ),

        'draftJournals',
        (
            SELECT COUNT(*)
            FROM finance.journal_entries
            WHERE status='draft'
        ),

        'unbalancedJournals',
        (
            SELECT COUNT(*)
            FROM (
                SELECT j.id
                FROM finance.journal_entries j
                LEFT JOIN finance.journal_lines l
                  ON l.journal_id=j.id
                WHERE j.status='posted'
                GROUP BY j.id
                HAVING
                    COALESCE(SUM(l.debit_cents),0)
                    <>
                    COALESCE(SUM(l.credit_cents),0)
                    OR COUNT(l.id)<2
            ) q
        ),

        'pendingDeposits',
        (
            SELECT COUNT(*)
            FROM finance.payment_requests
            WHERE request_type='deposit'
              AND status='pending'
        ),

        'pendingWithdrawals',
        (
            SELECT COUNT(*)
            FROM finance.payment_requests
            WHERE request_type='withdrawal'
              AND status='pending'
        ),

        'approvedUnsettledRequests',
        (
            SELECT COUNT(*)
            FROM finance.payment_requests
            WHERE status='approved'
              AND journal_id IS NULL
        ),

        'invalidSettledRequests',
        (
            SELECT COUNT(*)
            FROM finance.payment_requests p
            LEFT JOIN finance.journal_entries j
              ON j.id=p.journal_id
            WHERE p.status='settled'
              AND (
                  j.id IS NULL
                  OR j.status<>'posted'
                  OR j.operation_type<>p.request_type
              )
        ),

        'weeklySettlements',
        (
            SELECT COUNT(*)
            FROM finance.weekly_settlements
        ),

        'invalidWeeklySettlements',
        (
            SELECT COUNT(*)
            FROM finance.weekly_settlements s
            JOIN finance.weekly_profit_reports r
              ON r.id=s.report_id
            JOIN finance.journal_entries j
              ON j.id=s.journal_id
            WHERE j.status<>'posted'
               OR j.operation_type<>'distribution'
               OR r.status<>'reviewed'
               OR s.amount_cents>r.proposed_distribution_cents
               OR s.amount_cents>r.realized_profit_cents
               OR s.amount_cents<>(
                   SELECT COALESCE(SUM(l.credit_cents),0)
                   FROM finance.journal_lines l
                   WHERE l.journal_id=s.journal_id
               )
        ),

        'unsupportedCurrencyAccounts',
        (
            SELECT COUNT(*)
            FROM finance.accounts
            WHERE currency<>'USD'
        ),

        'invalidWithdrawalFees',
        (
            SELECT COUNT(*)
            FROM finance.payment_requests p
            JOIN finance.policy_versions v
              ON v.id=p.policy_id
            WHERE p.request_type='withdrawal'
              AND p.withdrawal_fee_cents<>
                  ROUND(
                      p.amount_cents::NUMERIC
                      *v.withdrawal_fee_bps/10000
                  )
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION
finance.prevent_settled_preview_line()
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.admin_accounting_health(UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_accounting_health(UUID)
TO veltora_admin_auth;

DO $$
BEGIN
    IF NOT EXISTS(
        SELECT 1
        FROM finance.system_settings
        WHERE id=1
          AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'REAL PAYMENTS MUST REMAIN DISABLED';
    END IF;

    IF EXISTS(
        SELECT 1
        FROM finance.accounts
        WHERE currency<>'USD'
    ) THEN
        RAISE EXCEPTION 'UNSUPPORTED ACCOUNT CURRENCY';
    END IF;
END;
$$;

COMMIT;