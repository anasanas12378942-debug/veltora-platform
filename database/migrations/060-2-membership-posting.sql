BEGIN;

CREATE OR REPLACE FUNCTION finance.post_test_membership(
    p_request UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    r membership.join_requests%ROWTYPE;
    v_cash UUID;
    v_member UUID;
    v_fee UUID;
    v_journal UUID;
BEGIN

    IF NOT EXISTS(
        SELECT 1 FROM finance.system_settings
        WHERE id=1 AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    SELECT * INTO STRICT r
    FROM membership.join_requests
    WHERE id=p_request
    FOR UPDATE;

    IF r.status<>'approved'
       OR r.payment_reference IS NULL
       OR r.payment_reference !~ '^TEST-[A-Za-z0-9_-]{6,190}$'
       OR r.reviewed_by IS NULL
       OR r.amount_cents<>50000
       OR r.fee_cents<>5000
       OR r.net_cents<>45000 THEN
        RAISE EXCEPTION 'INVALID TEST MEMBERSHIP';
    END IF;

    IF NOT EXISTS(
        SELECT 1 FROM finance.policy_versions p
        WHERE p.id=r.policy_id
          AND p.real_payments_enabled=false
          AND p.membership_amount_cents=r.amount_cents
          AND p.membership_fee_bps=1000
    ) THEN
        RAISE EXCEPTION 'MEMBERSHIP POLICY MISMATCH';
    END IF;

    SELECT id INTO STRICT v_cash
    FROM finance.accounts
    WHERE account_type='cash'
      AND user_id IS NULL
      AND currency='USD';

    SELECT id INTO STRICT v_member
    FROM finance.accounts
    WHERE account_type='member_available'
      AND user_id=r.user_id
      AND currency='USD';

    SELECT id INTO STRICT v_fee
    FROM finance.accounts
    WHERE account_type='membership_revenue'
      AND user_id IS NULL
      AND currency='USD';

    SELECT id INTO v_journal
    FROM finance.journal_entries
    WHERE operation_key=r.id;

    IF FOUND THEN

        IF NOT EXISTS(
            SELECT 1 FROM finance.journal_entries
            WHERE id=v_journal
              AND operation_type='membership'
              AND status='posted'
        ) OR (
            SELECT count(*)
            FROM finance.journal_lines
            WHERE journal_id=v_journal
        )<>3 OR EXISTS(
            SELECT 1
            FROM (
                VALUES
                    (v_cash,r.amount_cents,0::BIGINT),
                    (v_member,0::BIGINT,r.net_cents),
                    (v_fee,0::BIGINT,r.fee_cents)
            ) AS expected(account_id,debit,credit)
            WHERE NOT EXISTS(
                SELECT 1 FROM finance.journal_lines l
                WHERE l.journal_id=v_journal
                  AND l.account_id=expected.account_id
                  AND l.debit_cents=expected.debit
                  AND l.credit_cents=expected.credit
            )
        ) THEN
            RAISE EXCEPTION 'MEMBERSHIP JOURNAL CONFLICT';
        END IF;

        RETURN v_journal;
    END IF;

    INSERT INTO finance.journal_entries(
        operation_key,
        operation_type,
        description,
        actor_id,
        status
    )
    VALUES(
        r.id,
        'membership',
        'TEST MEMBERSHIP: '||r.payment_reference,
        r.reviewed_by,
        'draft'
    )
    RETURNING id INTO v_journal;

    INSERT INTO finance.journal_lines(
        journal_id,account_id,debit_cents,credit_cents
    )
    VALUES
        (v_journal,v_cash,r.amount_cents,0),
        (v_journal,v_member,0,r.net_cents),
        (v_journal,v_fee,0,r.fee_cents);

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_journal;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        r.reviewed_by,
        'test_membership_posted',
        'join_request',
        r.id,
        jsonb_build_object(
            'journalId',v_journal,
            'grossCents',r.amount_cents,
            'feeCents',r.fee_cents,
            'netCents',r.net_cents,
            'realPayment',false
        )
    );

    RETURN v_journal;

END;
$$;

CREATE OR REPLACE FUNCTION finance.on_membership_approved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
    IF OLD.status='pending'
       AND NEW.status='approved' THEN

        PERFORM finance.post_test_membership(NEW.id);

    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_membership_posting
ON membership.join_requests;

CREATE TRIGGER finance_membership_posting
AFTER UPDATE OF status
ON membership.join_requests
FOR EACH ROW
EXECUTE FUNCTION finance.on_membership_approved();

REVOKE ALL ON FUNCTION
finance.post_test_membership(UUID),
finance.on_membership_approved()
FROM PUBLIC,veltora_app,veltora_admin_auth;

DO $$
DECLARE
    r RECORD;
    v_first UUID;
    v_second UUID;
BEGIN

    FOR r IN
        SELECT id
        FROM membership.join_requests
        WHERE status='approved'
        ORDER BY id
    LOOP

        v_first:=finance.post_test_membership(r.id);
        v_second:=finance.post_test_membership(r.id);

        IF v_first IS DISTINCT FROM v_second THEN
            RAISE EXCEPTION 'DUPLICATE POSTING TEST FAILED';
        END IF;

    END LOOP;

    IF EXISTS(
        SELECT j.id
        FROM finance.journal_entries j
        JOIN finance.journal_lines l
          ON l.journal_id=j.id
        WHERE j.status='posted'
        GROUP BY j.id
        HAVING SUM(l.debit_cents)<>SUM(l.credit_cents)
    ) THEN
        RAISE EXCEPTION 'UNBALANCED JOURNAL';
    END IF;

    RAISE NOTICE 'PASSED: Membership posting';
    RAISE NOTICE 'PASSED: Duplicate protection';
    RAISE NOTICE 'PASSED: Journal balance';

END;
$$;

COMMIT;

SELECT
    u.status,
    w.available_cents/100.0 AS available_usd,
    w.reserved_cents/100.0 AS reserved_usd,
    w.total_cents/100.0 AS total_usd
FROM identity.users u
CROSS JOIN LATERAL finance.member_wallet(u.id) w
WHERE u.role='member'
  AND u.status='active';

SELECT finance.integrity_report();