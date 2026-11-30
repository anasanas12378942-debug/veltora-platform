BEGIN;

DO $$
DECLARE
    v_cash UUID;
    v_equity UUID;
    v_original UUID;
    v_reversal UUID;
    v_invalid UUID;
    v_before BIGINT;
    v_equity_before BIGINT;
    v_blocked BOOLEAN;
BEGIN

    SELECT id INTO STRICT v_cash
    FROM finance.accounts
    WHERE account_type='cash';

    SELECT id INTO STRICT v_equity
    FROM finance.accounts
    WHERE account_type='retained_earnings';

    v_before:=finance.account_balance(v_cash);
    v_equity_before:=finance.account_balance(v_equity);

    INSERT INTO finance.journal_entries(
        operation_key,operation_type,description
    )
    VALUES(
        gen_random_uuid(),'deposit','REVERSAL TEST'
    )
    RETURNING id INTO v_original;

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    VALUES
        (v_original,v_cash,10000,0),
        (v_original,v_equity,0,10000);

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_original;

    IF finance.account_balance(v_cash)<>v_before+10000 THEN
        RAISE EXCEPTION 'ORIGINAL POSTING FAILED';
    END IF;

    RAISE NOTICE 'PASS: Original journal posting';

    v_blocked:=FALSE;

    BEGIN

        INSERT INTO finance.journal_entries(
            operation_key,operation_type,
            description,reversal_of
        )
        VALUES(
            gen_random_uuid(),'reversal',
            'INVALID REVERSAL',v_original
        )
        RETURNING id INTO v_invalid;

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES
            (v_invalid,v_cash,0,5000),
            (v_invalid,v_equity,5000,0);

        UPDATE finance.journal_entries
        SET status='posted'
        WHERE id=v_invalid;

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM<>'REVERSAL DOES NOT MATCH ORIGINAL' THEN
            RAISE;
        END IF;

        v_blocked:=TRUE;

    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'INVALID REVERSAL ACCEPTED';
    END IF;

    RAISE NOTICE 'PASS: Incorrect reversal rejected';

    INSERT INTO finance.journal_entries(
        operation_key,operation_type,
        description,reversal_of
    )
    VALUES(
        gen_random_uuid(),'reversal',
        'EXACT REVERSAL TEST',v_original
    )
    RETURNING id INTO v_reversal;

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    SELECT
        v_reversal,
        account_id,
        credit_cents,
        debit_cents
    FROM finance.journal_lines
    WHERE journal_id=v_original;

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_reversal;

    RAISE NOTICE 'PASS: Exact reversal posting';

    IF finance.account_balance(v_cash)<>v_before
       OR finance.account_balance(v_equity)<>v_equity_before THEN

        RAISE EXCEPTION 'BALANCE RESTORATION FAILED';

    END IF;

    RAISE NOTICE 'PASS: Original balances restored';

    v_blocked:=FALSE;

    BEGIN

        INSERT INTO finance.journal_entries(
            operation_key,operation_type,
            description,reversal_of
        )
        VALUES(
            gen_random_uuid(),'reversal',
            'DUPLICATE REVERSAL',v_original
        );

    EXCEPTION WHEN unique_violation THEN

        v_blocked:=TRUE;

    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'DUPLICATE REVERSAL ACCEPTED';
    END IF;

    RAISE NOTICE 'PASS: Duplicate reversal rejected';

    IF NOT EXISTS(
        SELECT 1
        FROM finance.journal_entries
        WHERE id=v_original
          AND status='posted'
          AND operation_type='deposit'
    ) THEN

        RAISE EXCEPTION 'ORIGINAL JOURNAL LOST';

    END IF;

    RAISE NOTICE 'PASS: Original journal preserved';

    IF (
        SELECT COUNT(*)
        FROM finance.journal_lines
        WHERE journal_id=v_original
    )<>2 THEN

        RAISE EXCEPTION 'ORIGINAL LINES LOST';

    END IF;

    RAISE NOTICE 'PASS: Original journal lines preserved';

    RAISE NOTICE 'PASS: 7 REVERSAL ENGINE CHECKS';

END;
$$;

ROLLBACK;

SELECT jsonb_pretty(finance.integrity_report());