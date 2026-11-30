BEGIN;

DO $$
DECLARE
    v_sql TEXT;
BEGIN

    v_sql := pg_get_functiondef(
        'finance.admin_settle_test_payment(uuid,uuid,text)'::regprocedure
    );

    IF position(
        'finance.account_balance(v_member)' IN v_sql
    )=0 THEN
        RAISE EXCEPTION 'UNEXPECTED SETTLEMENT VERSION';
    END IF;

    v_sql := regexp_replace(
        v_sql,
        'finance\.account_balance\(v_member\)\s*<v_request\.amount_cents',
        'GREATEST(0,finance.account_balance(v_member)-65000)<v_request.amount_cents'
    );

    IF position('GREATEST(0,finance.account_balance(v_member)-65000)' IN v_sql)=0 THEN
        RAISE EXCEPTION 'SETTLEMENT UPDATE FAILED';
    END IF;

    EXECUTE v_sql;

END;
$$;

COMMIT;