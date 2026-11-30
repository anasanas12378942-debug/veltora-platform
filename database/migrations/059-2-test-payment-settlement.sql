BEGIN;

ALTER TABLE finance.accounts
DROP CONSTRAINT accounts_account_type_check;

ALTER TABLE finance.accounts
ADD CONSTRAINT accounts_account_type_check
CHECK (
    account_type IN (
        'cash',
        'member_available',
        'member_reserved',
        'membership_revenue',
        'retained_earnings',
        'distribution_expense',
        'withdrawal_fee_revenue'
    )
);

INSERT INTO finance.accounts(account_type,currency)
VALUES('withdrawal_fee_revenue','USD')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION finance.protect_payment_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'PAYMENT REQUEST DELETION FORBIDDEN';
    END IF;

    IF TG_OP='INSERT' THEN
        IF NEW.status<>'pending'
           OR NEW.journal_id IS NOT NULL
           OR NEW.reviewed_by IS NOT NULL
           OR NEW.reviewed_at IS NOT NULL THEN
            RAISE EXCEPTION 'INVALID NEW REQUEST';
        END IF;

        RETURN NEW;
    END IF;

    IF (
        NEW.id,
        NEW.user_id,
        NEW.operation_key,
        NEW.request_type,
        NEW.amount_cents,
        NEW.created_at,
        NEW.policy_id,
        NEW.withdrawal_fee_cents
    ) IS DISTINCT FROM (
        OLD.id,
        OLD.user_id,
        OLD.operation_key,
        OLD.request_type,
        OLD.amount_cents,
        OLD.created_at,
        OLD.policy_id,
        OLD.withdrawal_fee_cents
    ) THEN
        RAISE EXCEPTION 'REQUEST DETAILS ARE IMMUTABLE';
    END IF;

    IF OLD.status='pending' THEN

        IF NEW.status NOT IN (
            'approved','rejected','cancelled'
        ) OR NEW.journal_id IS NOT NULL THEN
            RAISE EXCEPTION 'INVALID REQUEST TRANSITION';
        END IF;

        IF NEW.status IN ('approved','rejected')
           AND (
               NEW.reviewed_by IS NULL
               OR NEW.reviewed_at IS NULL
               OR NEW.review_note IS NULL
           ) THEN
            RAISE EXCEPTION 'REVIEW DETAILS REQUIRED';
        END IF;

    ELSIF OLD.status='approved'
          AND NEW.status='settled' THEN

        IF NOT EXISTS(
            SELECT 1
            FROM finance.system_settings
            WHERE id=1
              AND real_payments_enabled=false
        ) THEN
            RAISE EXCEPTION 'TEST MODE REQUIRED';
        END IF;

        IF (
            NEW.reviewed_by,
            NEW.reviewed_at,
            NEW.review_note,
            NEW.external_reference
        ) IS DISTINCT FROM (
            OLD.reviewed_by,
            OLD.reviewed_at,
            OLD.review_note,
            OLD.external_reference
        ) THEN
            RAISE EXCEPTION 'REVIEW HISTORY IS IMMUTABLE';
        END IF;

        IF NOT EXISTS(
            SELECT 1
            FROM finance.journal_entries j
            WHERE j.id=NEW.journal_id
              AND j.operation_key=OLD.operation_key
              AND j.operation_type=OLD.request_type
              AND j.status='posted'
        ) THEN
            RAISE EXCEPTION 'VALID POSTED JOURNAL REQUIRED';
        END IF;

    ELSE
        RAISE EXCEPTION 'INVALID REQUEST TRANSITION';
    END IF;

    NEW.updated_at:=clock_timestamp();

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_settle_test_payment(
    p_admin UUID,
    p_request UUID,
    p_reference TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_request finance.payment_requests%ROWTYPE;
    v_cash UUID;
    v_member UUID;
    v_fee_account UUID;
    v_journal UUID;
    v_reference TEXT;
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

    IF p_reference IS NULL
       OR p_reference !~ '^TEST-[A-Za-z0-9_-]{6,190}$' THEN
        RAISE EXCEPTION 'VALID TEST REFERENCE REQUIRED';
    END IF;

    PERFORM pg_advisory_xact_lock(59201);

    SELECT *
    INTO STRICT v_request
    FROM finance.payment_requests
    WHERE id=p_request
    FOR UPDATE;

    IF v_request.status='settled' THEN
        IF NOT EXISTS(
            SELECT 1
            FROM finance.test_payment_settlements
            WHERE request_id=p_request
              AND settlement_reference=p_reference
        ) THEN
            RAISE EXCEPTION 'SETTLEMENT REFERENCE CONFLICT';
        END IF;

        RETURN v_request.journal_id;
    END IF;

    IF v_request.status<>'approved' THEN
        RAISE EXCEPTION 'APPROVED REQUEST REQUIRED';
    END IF;

    PERFORM communication.require_active_member(
        v_request.user_id
    );

    SELECT id INTO STRICT v_cash
    FROM finance.accounts
    WHERE account_type='cash'
      AND user_id IS NULL
      AND currency='USD';

    SELECT id INTO STRICT v_member
    FROM finance.accounts
    WHERE account_type='member_available'
      AND user_id=v_request.user_id
      AND currency='USD';

    SELECT id INTO STRICT v_fee_account
    FROM finance.accounts
    WHERE account_type='withdrawal_fee_revenue'
      AND user_id IS NULL
      AND currency='USD';

    IF v_request.request_type='deposit' THEN

        IF v_request.external_reference IS DISTINCT FROM
           p_reference THEN
            RAISE EXCEPTION 'DEPOSIT REFERENCE MISMATCH';
        END IF;

    ELSIF v_request.request_type='withdrawal' THEN

        IF finance.account_balance(v_member)
           <v_request.amount_cents THEN
            RAISE EXCEPTION 'INSUFFICIENT MEMBER BALANCE';
        END IF;

        IF finance.account_balance(v_cash)
           <v_request.withdrawal_net_cents THEN
            RAISE EXCEPTION 'INSUFFICIENT TEST LIQUIDITY';
        END IF;

    ELSE
        RAISE EXCEPTION 'INVALID REQUEST TYPE';
    END IF;

    INSERT INTO finance.journal_entries(
        operation_key,
        operation_type,
        description,
        actor_id,
        status
    )
    VALUES(
        v_request.operation_key,
        v_request.request_type,
        'TEST PAYMENT SETTLEMENT: '||p_reference,
        p_admin,
        'draft'
    )
    RETURNING id INTO v_journal;

    IF v_request.request_type='deposit' THEN

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES
        (
            v_journal,v_cash,
            v_request.amount_cents,0
        ),
        (
            v_journal,v_member,
            0,v_request.amount_cents
        );

    ELSE

        INSERT INTO finance.journal_lines(
            journal_id,account_id,debit_cents,credit_cents
        )
        VALUES
        (
            v_journal,v_member,
            v_request.amount_cents,0
        ),
        (
            v_journal,v_cash,
            0,v_request.withdrawal_net_cents
        );

        IF v_request.withdrawal_fee_cents>0 THEN

            INSERT INTO finance.journal_lines(
                journal_id,
                account_id,
                debit_cents,
                credit_cents
            )
            VALUES(
                v_journal,
                v_fee_account,
                0,
                v_request.withdrawal_fee_cents
            );

        END IF;

    END IF;

    UPDATE finance.journal_entries
    SET status='posted'
    WHERE id=v_journal;

    INSERT INTO finance.test_payment_settlements(
        request_id,
        journal_id,
        settlement_reference,
        settled_by
    )
    VALUES(
        p_request,
        v_journal,
        p_reference,
        p_admin
    );

    UPDATE finance.payment_requests
    SET status='settled',
        journal_id=v_journal
    WHERE id=p_request;

    INSERT INTO audit.events(
        actor_id,
        action,
        entity_type,
        entity_id,
        metadata
    )
    VALUES(
        p_admin,
        'test_payment_settled',
        'payment_request',
        p_request,
        jsonb_build_object(
            'journalId',v_journal,
            'amountCents',v_request.amount_cents::TEXT,
            'feeCents',v_request.withdrawal_fee_cents::TEXT,
            'netCents',v_request.withdrawal_net_cents::TEXT,
            'realPayment',false
        )
    );

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    VALUES(
        v_request.user_id,
        'التسوية المالية الاختبارية',
        'تم تسجيل العملية في الحساب الاختباري دون تحويل أموال حقيقية.'
    );

    RETURN v_journal;
END;
$$;

CREATE TABLE IF NOT EXISTS finance.test_payment_settlements(
    request_id UUID PRIMARY KEY
        REFERENCES finance.payment_requests(id),

    journal_id UUID NOT NULL UNIQUE
        REFERENCES finance.journal_entries(id),

    settlement_reference TEXT NOT NULL UNIQUE
        CHECK (
            settlement_reference
            ~ '^TEST-[A-Za-z0-9_-]{6,190}$'
        ),

    settled_by UUID NOT NULL
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS protect_test_payment_settlements
ON finance.test_payment_settlements;

CREATE TRIGGER protect_test_payment_settlements
BEFORE UPDATE OR DELETE
ON finance.test_payment_settlements
FOR EACH ROW
EXECUTE FUNCTION finance.protect_distribution_history();

REVOKE ALL ON finance.test_payment_settlements
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.admin_settle_test_payment(UUID,UUID,TEXT)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_settle_test_payment(UUID,UUID,TEXT)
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

    IF (
        SELECT COUNT(*)
        FROM finance.accounts
        WHERE account_type='withdrawal_fee_revenue'
          AND currency='USD'
    )<>1 THEN
        RAISE EXCEPTION 'FEE ACCOUNT CHECK FAILED';
    END IF;
END;
$$;

COMMIT;

SELECT finance.integrity_report();