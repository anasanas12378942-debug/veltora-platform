BEGIN;

ALTER TABLE finance.payment_requests

ADD COLUMN withdrawal_fee_cents BIGINT NOT NULL DEFAULT 0
CHECK(withdrawal_fee_cents>=0),

ADD COLUMN withdrawal_net_cents BIGINT
GENERATED ALWAYS AS (
    amount_cents-withdrawal_fee_cents
) STORED;

ALTER TABLE finance.payment_requests

ADD CONSTRAINT finance_request_fee_check

CHECK(
    withdrawal_fee_cents<amount_cents
    AND (
        request_type='withdrawal'
        OR withdrawal_fee_cents=0
    )
);

CREATE UNIQUE INDEX finance_pending_withdrawal_unique

ON finance.payment_requests(user_id)

WHERE request_type='withdrawal'
AND status IN ('pending','approved');

CREATE OR REPLACE FUNCTION finance.protect_withdrawal_fee()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.withdrawal_fee_cents
       IS DISTINCT FROM OLD.withdrawal_fee_cents THEN

        RAISE EXCEPTION 'WITHDRAWAL FEE IS IMMUTABLE';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_withdrawal_fee_protection

BEFORE UPDATE
ON finance.payment_requests

FOR EACH ROW

EXECUTE FUNCTION finance.protect_withdrawal_fee();

CREATE OR REPLACE FUNCTION finance.member_create_withdrawal_request(

    p_user UUID,
    p_operation UUID,
    p_amount BIGINT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_id UUID;
    v_available BIGINT;
    v_fee BIGINT;
    v_policy finance.policy_versions%ROWTYPE;
    v_existing finance.payment_requests%ROWTYPE;

BEGIN

    PERFORM communication.require_active_member(p_user);

    IF p_operation IS NULL
       OR p_amount IS NULL
       OR p_amount NOT BETWEEN 100 AND 100000000 THEN

        RAISE EXCEPTION 'INVALID WITHDRAWAL AMOUNT';

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM finance.system_settings

        WHERE id=1
          AND real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'TEST MODE REQUIRED';

    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'withdrawal:'||p_user::TEXT,
            0
        )
    );

    SELECT *

    INTO v_existing

    FROM finance.payment_requests

    WHERE operation_key=p_operation;

    IF FOUND THEN

        IF v_existing.user_id IS DISTINCT FROM p_user
           OR v_existing.request_type<>'withdrawal'
           OR v_existing.amount_cents IS DISTINCT FROM p_amount THEN

            RAISE EXCEPTION 'OPERATION KEY CONFLICT';

        END IF;

        RETURN v_existing.id;

    END IF;

    IF EXISTS(

        SELECT 1

        FROM finance.payment_requests

        WHERE user_id=p_user
          AND request_type='withdrawal'
          AND status IN ('pending','approved')

    ) THEN

        RAISE EXCEPTION 'UNRESOLVED WITHDRAWAL EXISTS';

    END IF;

    SELECT p.*

    INTO STRICT v_policy

    FROM finance.active_policy a

    JOIN finance.policy_versions p
      ON p.id=a.policy_id

    WHERE a.id=1;

    SELECT finance.account_balance(a.id)

    INTO STRICT v_available

    FROM finance.accounts a

    WHERE a.user_id=p_user
      AND a.account_type='member_available';

    IF p_amount>v_available THEN

        RAISE EXCEPTION 'INSUFFICIENT AVAILABLE BALANCE';

    END IF;

    v_fee:=round(
        p_amount::NUMERIC
        *v_policy.withdrawal_fee_bps
        /10000
    )::BIGINT;

    IF v_fee>=p_amount THEN

        RAISE EXCEPTION 'INVALID WITHDRAWAL FEE';

    END IF;

    INSERT INTO finance.payment_requests(

        operation_key,
        user_id,
        request_type,
        amount_cents,
        withdrawal_fee_cents,
        policy_id,
        status

    )
    VALUES(

        p_operation,
        p_user,
        'withdrawal',
        p_amount,
        v_fee,
        v_policy.id,
        'pending'

    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_user,
        'test_withdrawal_requested',
        'payment_request',
        v_id,
        jsonb_build_object(

            'amountCents',p_amount::TEXT,
            'feeCents',v_fee::TEXT,
            'netCents',(p_amount-v_fee)::TEXT,
            'realPayment',false

        )

    );

    INSERT INTO communication.notifications(

        user_id,
        title,
        message

    )
    SELECT

        id,
        'طلب سحب تجريبي',
        'يوجد طلب سحب جديد بانتظار المراجعة.'

    FROM identity.users

    WHERE role='super_admin'
      AND status='active';

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_review_withdrawal_request(

    p_admin UUID,
    p_request UUID,
    p_decision TEXT,
    p_note TEXT

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_request finance.payment_requests%ROWTYPE;
    v_available BIGINT;

BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_decision IS NULL
       OR p_decision NOT IN ('approved','rejected') THEN

        RAISE EXCEPTION 'INVALID DECISION';

    END IF;

    IF p_note IS NULL
       OR length(btrim(p_note)) NOT BETWEEN 3 AND 500 THEN

        RAISE EXCEPTION 'REVIEW NOTE REQUIRED';

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM finance.system_settings

        WHERE id=1
          AND real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'TEST MODE REQUIRED';

    END IF;

    SELECT *

    INTO v_request

    FROM finance.payment_requests

    WHERE id=p_request
      AND request_type='withdrawal'
      AND status='pending'

    FOR UPDATE;

    IF NOT FOUND THEN

        RETURN FALSE;

    END IF;

    IF p_decision='approved' THEN

        SELECT finance.account_balance(a.id)

        INTO STRICT v_available

        FROM finance.accounts a

        WHERE a.user_id=v_request.user_id
          AND a.account_type='member_available';

        IF v_available<v_request.amount_cents THEN

            RAISE EXCEPTION 'INSUFFICIENT AVAILABLE BALANCE';

        END IF;

    END IF;

    UPDATE finance.payment_requests

    SET

        status=p_decision,
        reviewed_by=p_admin,
        reviewed_at=clock_timestamp(),
        review_note=btrim(p_note)

    WHERE id=p_request
      AND status='pending';

    IF NOT FOUND THEN

        RETURN FALSE;

    END IF;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'test_withdrawal_reviewed',
        'payment_request',
        p_request,
        jsonb_build_object(

            'memberId',v_request.user_id,
            'decision',p_decision,
            'amountCents',v_request.amount_cents::TEXT,
            'settlementEnabled',false

        )

    );

    INSERT INTO communication.notifications(

        user_id,
        title,
        message

    )
    VALUES(

        v_request.user_id,

        'تحديث طلب السحب التجريبي',

        CASE

            WHEN p_decision='approved'

            THEN 'تم قبول الطلب إدارياً دون تنفيذ تحويل مالي.'

            ELSE 'تم رفض طلب السحب التجريبي.'

        END

    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION finance.member_cancel_withdrawal_request(

    p_user UUID,
    p_request UUID

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM communication.require_active_member(p_user);

    UPDATE finance.payment_requests

    SET status='cancelled'

    WHERE id=p_request
      AND user_id=p_user
      AND request_type='withdrawal'
      AND status='pending';

    IF NOT FOUND THEN

        RETURN FALSE;

    END IF;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_user,
        'test_withdrawal_cancelled',
        'payment_request',
        p_request,
        jsonb_build_object(
            'realPayment',false
        )

    );

    RETURN TRUE;

END;
$$;

REVOKE ALL ON FUNCTION

finance.protect_withdrawal_fee()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.member_create_withdrawal_request(UUID,UUID,BIGINT),
finance.member_cancel_withdrawal_request(UUID,UUID)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.admin_review_withdrawal_request(UUID,UUID,TEXT,TEXT)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

finance.member_create_withdrawal_request(UUID,UUID,BIGINT),
finance.member_cancel_withdrawal_request(UUID,UUID)

TO veltora_app;

GRANT EXECUTE ON FUNCTION

finance.admin_review_withdrawal_request(UUID,UUID,TEXT,TEXT)

TO veltora_admin_auth;

COMMIT;