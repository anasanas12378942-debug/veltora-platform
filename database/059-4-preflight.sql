BEGIN;

DO $$
DECLARE
    v_health JSONB;
    v_admin UUID;
    v_report JSONB;
BEGIN
    SELECT id INTO STRICT v_admin
    FROM identity.users
    WHERE role='super_admin'
      AND status='active'
    ORDER BY created_at
    LIMIT 1;

    v_health := finance.integrity_report();

    IF (v_health->>'unbalancedJournals')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'UNBALANCED JOURNALS';
    END IF;

    IF (v_health->>'negativeAccounts')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'NEGATIVE ACCOUNTS';
    END IF;

    IF (v_health->>'trialBalanceCents')::NUMERIC
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'TRIAL BALANCE FAILED';
    END IF;

    IF (v_health->>'membersMissingAccounts')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'MISSING MEMBER ACCOUNTS';
    END IF;

    IF (v_health->>'draftJournals')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'UNFINISHED JOURNALS';
    END IF;

    IF (v_health->>'realPaymentsEnabled')::BOOLEAN
       IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'REAL PAYMENTS NOT DISABLED';
    END IF;

    RAISE NOTICE 'PASSED: Ledger integrity';

    v_report := finance.admin_accounting_health(v_admin);

    IF (v_report->>'invalidSettledRequests')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'INVALID PAYMENT SETTLEMENT';
    END IF;

    IF (v_report->>'invalidWeeklySettlements')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'INVALID WEEKLY SETTLEMENT';
    END IF;

    IF (v_report->>'invalidWithdrawalFees')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'INVALID WITHDRAWAL FEE';
    END IF;

    IF (v_report->>'unsupportedCurrencyAccounts')::BIGINT
       IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'INVALID ACCOUNT CURRENCY';
    END IF;

    RAISE NOTICE 'PASSED: Accounting health';

    IF has_function_privilege(
        'veltora_app',
        'finance.admin_settle_test_payment(uuid,uuid,text)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'MEMBER SETTLEMENT ACCESS';
    END IF;

    IF NOT has_function_privilege(
        'veltora_admin_auth',
        'finance.admin_settle_test_payment(uuid,uuid,text)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'ADMIN SETTLEMENT ACCESS MISSING';
    END IF;

    IF has_table_privilege(
        'veltora_app',
        'finance.journal_entries',
        'INSERT,UPDATE,DELETE'
    ) THEN
        RAISE EXCEPTION 'UNSAFE JOURNAL ACCESS';
    END IF;

    IF has_table_privilege(
        'veltora_admin_auth',
        'finance.journal_entries',
        'INSERT,UPDATE,DELETE'
    ) THEN
        RAISE EXCEPTION 'UNSAFE ADMIN JOURNAL ACCESS';
    END IF;

    IF has_table_privilege(
        'veltora_app',
        'finance.journal_lines',
        'INSERT,UPDATE,DELETE'
    ) THEN
        RAISE EXCEPTION 'UNSAFE JOURNAL LINE ACCESS';
    END IF;

    IF has_table_privilege(
        'veltora_admin_auth',
        'finance.journal_lines',
        'INSERT,UPDATE,DELETE'
    ) THEN
        RAISE EXCEPTION 'UNSAFE ADMIN JOURNAL LINE ACCESS';
    END IF;

    RAISE NOTICE 'PASSED: Financial permissions';

    RAISE NOTICE 'PASSED: Real payments disabled';
END;
$$;

SELECT jsonb_pretty(finance.integrity_report());

ROLLBACK;