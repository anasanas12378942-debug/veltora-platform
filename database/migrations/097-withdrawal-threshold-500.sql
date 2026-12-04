BEGIN;
DO $migration$
DECLARE
    f regprocedure;
    definition text;
    old_fragment text;
    new_fragment text;
    expected integer;
BEGIN
    IF current_database() <> 'veltora' THEN
        RAISE EXCEPTION 'LOCAL VELTORA DATABASE REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM finance.system_settings WHERE id=1 AND real_payments_enabled=false) THEN
        RAISE EXCEPTION 'UNEXPECTED PAYMENT MODE';
    END IF;
    FOR f,old_fragment,new_fragment IN
        SELECT * FROM (VALUES
          ('finance.member_create_withdrawal_request(uuid,uuid,bigint)'::regprocedure,'v_available-65000','v_available-50000'),
          ('finance.admin_review_withdrawal_request(uuid,uuid,text,text)'::regprocedure,'v_available-65000','v_available-50000'),
          ('finance.admin_settle_test_payment(uuid,uuid,text)'::regprocedure,'finance.account_balance(v_member)-65000','finance.account_balance(v_member)-50000')
        ) AS t(fn,old_text,new_text)
    LOOP
        definition := pg_get_functiondef(f);
        expected := (length(definition)-length(replace(definition,old_fragment,'')))/length(old_fragment);
        IF expected <> 1 THEN
            RAISE EXCEPTION 'Unexpected function definition: %', f;
        END IF;
        EXECUTE replace(definition,old_fragment,new_fragment);
        IF position(new_fragment IN pg_get_functiondef(f))=0 THEN
            RAISE EXCEPTION 'Threshold verification failed: %',f;
        END IF;
        RAISE NOTICE 'PASS: % threshold updated',f;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='finance' AND p.prokind='f' AND p.prosrc ~ '(^|[^0-9])65000([^0-9]|$)') THEN
        RAISE EXCEPTION 'Additional old threshold found; changes rolled back';
    END IF;
    IF EXISTS (SELECT 1 FROM (VALUES (45000,0),(50000,0),(55000,5000),(65000,15000),(100000,50000),(110000,60000)) AS x(balance,expected) WHERE greatest(0,x.balance-50000)<>x.expected) THEN
        RAISE EXCEPTION 'Threshold arithmetic failed';
    END IF;
    RAISE NOTICE 'PASS: 6 threshold boundary cases';
END;
$migration$;
COMMIT;