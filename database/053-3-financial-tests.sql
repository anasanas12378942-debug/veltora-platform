BEGIN;

DO $$
DECLARE
    v_cash UUID;
    v_equity UUID;
    v_journal UUID;
    v_key UUID := gen_random_uuid();
    v_before BIGINT;
    v_blocked BOOLEAN;
BEGIN

    SELECT id INTO STRICT v_cash
    FROM finance.accounts
    WHERE account_type='cash';

    SELECT id INTO STRICT v_equity
    FROM finance.accounts
    WHERE account_type='retained_earnings';

    v_before := finance.account_balance(v_cash);

    INSERT INTO finance.journal_entries(
        operation_key,operation_type,description
    )
    VALUES(
        v_key,'deposit','ROLLBACK TEST'
    )
    RETURNING id INTO v_journal;

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    VALUES
        (v_journal,v_cash,10000,0),
        (v_journal,v_equity,0,10000);

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_journal;

    IF finance.account_balance(v_cash)<>v_before+10000 THEN
        RAISE EXCEPTION 'BALANCE TEST FAILED';
    END IF;

    RAISE NOTICE 'PASS: Balanced journal posting';
    RAISE NOTICE 'PASS: Accurate balance calculation';

    v_blocked:=FALSE;

    BEGIN
        INSERT INTO finance.journal_entries(
            operation_key,operation_type,description
        )
        VALUES(v_key,'deposit','DUPLICATE TEST');

    EXCEPTION WHEN unique_violation THEN
        v_blocked:=TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'DUPLICATE PROTECTION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Duplicate operation protection';

    v_blocked:=FALSE;

    BEGIN
        UPDATE finance.journal_entries
        SET description='MODIFIED'
        WHERE id=v_journal;

    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM<>'POSTED JOURNAL IS IMMUTABLE' THEN
            RAISE;
        END IF;
        v_blocked:=TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'JOURNAL PROTECTION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Posted journal immutability';

    v_blocked:=FALSE;

    BEGIN
        DELETE FROM finance.journal_lines
        WHERE journal_id=v_journal;

    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM<>'JOURNAL LINES ARE IMMUTABLE' THEN
            RAISE;
        END IF;
        v_blocked:=TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'LINE PROTECTION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Journal line protection';

    v_blocked:=FALSE;

    BEGIN
        INSERT INTO finance.journal_entries(
            operation_key,operation_type,description
        )
        VALUES(
            gen_random_uuid(),'deposit','UNBALANCED TEST'
        )
        RETURNING id INTO v_journal;

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES(v_journal,v_cash,100,0);

        UPDATE finance.journal_entries
        SET status='posted'
        WHERE id=v_journal;

    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM<>'UNBALANCED JOURNAL' THEN
            RAISE;
        END IF;
        v_blocked:=TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'UNBALANCED JOURNAL PROTECTION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Unbalanced journal rejection';

    v_blocked:=FALSE;

    BEGIN
        INSERT INTO finance.journal_entries(
            operation_key,operation_type,description
        )
        VALUES(
            gen_random_uuid(),'withdrawal','OVERSPEND TEST'
        )
        RETURNING id INTO v_journal;

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES
        (
            v_journal,v_equity,
            finance.account_balance(v_cash)+1,0
        ),
        (
            v_journal,v_cash,0,
            finance.account_balance(v_cash)+1
        );

        UPDATE finance.journal_entries
        SET status='posted'
        WHERE id=v_journal;

    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM<>'INSUFFICIENT BALANCE' THEN
            RAISE;
        END IF;
        v_blocked:=TRUE;
    END;

    IF NOT v_blocked THEN
        RAISE EXCEPTION 'NEGATIVE BALANCE PROTECTION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Negative balance protection';

    RAISE NOTICE 'PASS: 7 FINANCIAL ENGINE CHECKS';

END;
$$;

ROLLBACK;

SELECT finance.integrity_report();