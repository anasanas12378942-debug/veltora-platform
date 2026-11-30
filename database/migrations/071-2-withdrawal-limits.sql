BEGIN;

DO $$
DECLARE
    v_sql TEXT;
BEGIN

    v_sql := pg_get_functiondef(
        'finance.member_create_withdrawal_request(uuid,uuid,bigint)'::regprocedure
    );

    IF position('p_amount NOT BETWEEN 100 AND 100000000' IN v_sql)=0
       OR position('IF p_amount>v_available THEN' IN v_sql)=0 THEN
        RAISE EXCEPTION 'UNEXPECTED FUNCTION VERSION';
    END IF;

    v_sql := replace(
        v_sql,
        'p_amount NOT BETWEEN 100 AND 100000000',
        'p_amount NOT BETWEEN 5000 AND 50000'
    );

    v_sql := replace(
        v_sql,
        'IF p_amount>v_available THEN',
        'IF p_amount>GREATEST(0,v_available-65000) THEN'
    );

    EXECUTE v_sql;

    v_sql := pg_get_functiondef(
        'finance.admin_review_withdrawal_request(uuid,uuid,text,text)'::regprocedure
    );

    IF position('IF v_available<v_request.amount_cents THEN' IN v_sql)=0 THEN
        RAISE EXCEPTION 'UNEXPECTED REVIEW FUNCTION VERSION';
    END IF;

    v_sql := replace(
        v_sql,
        'IF v_available<v_request.amount_cents THEN',
        'IF GREATEST(0,v_available-65000)<v_request.amount_cents THEN'
    );

    EXECUTE v_sql;

    RAISE NOTICE 'PASSED: WITHDRAWAL LIMITS UPDATED';

END;
$$;

COMMIT;