BEGIN;

ALTER TABLE finance.payment_requests

ADD COLUMN policy_id UUID
REFERENCES finance.policy_versions(id);

UPDATE finance.payment_requests

SET policy_id=(
    SELECT policy_id
    FROM finance.active_policy
    WHERE id=1
)

WHERE policy_id IS NULL;

ALTER TABLE finance.payment_requests

ALTER COLUMN policy_id SET NOT NULL;

CREATE UNIQUE INDEX finance_pending_deposit_unique

ON finance.payment_requests(user_id)

WHERE request_type='deposit'
AND status='pending';

CREATE OR REPLACE FUNCTION finance.protect_request_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.policy_id IS DISTINCT FROM OLD.policy_id THEN

        RAISE EXCEPTION 'REQUEST POLICY IS IMMUTABLE';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_request_policy_protection

BEFORE UPDATE
ON finance.payment_requests

FOR EACH ROW

EXECUTE FUNCTION finance.protect_request_policy();

CREATE OR REPLACE FUNCTION finance.member_create_deposit_request(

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
    v_policy UUID;
    v_existing finance.payment_requests%ROWTYPE;

BEGIN

    PERFORM communication.require_active_member(p_user);

    IF p_operation IS NULL
       OR p_amount IS NULL
       OR p_amount<100
       OR p_amount>100000000 THEN

        RAISE EXCEPTION 'INVALID DEPOSIT REQUEST';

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
            'deposit:'||p_user::TEXT,
            0
        )
    );

    SELECT *

    INTO v_existing

    FROM finance.payment_requests

    WHERE operation_key=p_operation;

    IF FOUND THEN

        IF v_existing.user_id IS DISTINCT FROM p_user
           OR v_existing.request_type<>'deposit'
           OR v_existing.amount_cents IS DISTINCT FROM p_amount THEN

            RAISE EXCEPTION 'OPERATION KEY CONFLICT';

        END IF;

        RETURN v_existing.id;

    END IF;

    IF EXISTS(

        SELECT 1

        FROM finance.payment_requests

        WHERE user_id=p_user
          AND request_type='deposit'
          AND status='pending'

    ) THEN

        RAISE EXCEPTION 'PENDING DEPOSIT EXISTS';

    END IF;

    SELECT policy_id

    INTO STRICT v_policy

    FROM finance.active_policy

    WHERE id=1;

    INSERT INTO finance.payment_requests(

        operation_key,
        user_id,
        request_type,
        amount_cents,
        status,
        policy_id

    )
    VALUES(

        p_operation,
        p_user,
        'deposit',
        p_amount,
        'pending',
        v_policy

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
        'test_deposit_requested',
        'payment_request',
        v_id,
        jsonb_build_object(

            'amountCents',p_amount::TEXT,
            'policyId',v_policy,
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
        'طلب إيداع تجريبي',
        'يوجد طلب إيداع تجريبي جديد بانتظار المراجعة.'

    FROM identity.users

    WHERE role='super_admin'
      AND status='active';

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_review_deposit_request(

    p_admin UUID,
    p_request UUID,
    p_decision TEXT,
    p_reference TEXT,
    p_note TEXT

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_user UUID;
    v_amount BIGINT;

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

    IF p_decision='approved' THEN

        IF p_reference IS NULL
           OR btrim(p_reference)
              !~ '^TEST-[A-Za-z0-9_-]{6,190}$' THEN

            RAISE EXCEPTION 'VALID TEST REFERENCE REQUIRED';

        END IF;

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM finance.system_settings

        WHERE id=1
          AND real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'TEST MODE REQUIRED';

    END IF;

    UPDATE finance.payment_requests

    SET

        status=p_decision,

        external_reference=CASE

            WHEN p_decision='approved'
            THEN btrim(p_reference)

            ELSE NULL

        END,

        reviewed_by=p_admin,

        reviewed_at=clock_timestamp(),

        review_note=btrim(p_note)

    WHERE id=p_request
      AND request_type='deposit'
      AND status='pending'

    RETURNING user_id,amount_cents

    INTO v_user,v_amount;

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
        'test_deposit_reviewed',
        'payment_request',
        p_request,
        jsonb_build_object(

            'memberId',v_user,
            'decision',p_decision,
            'amountCents',v_amount::TEXT,
            'settlementEnabled',false

        )

    );

    INSERT INTO communication.notifications(

        user_id,
        title,
        message

    )
    VALUES(

        v_user,

        'تحديث طلب الإيداع التجريبي',

        CASE

            WHEN p_decision='approved'

            THEN 'تمت الموافقة على الطلب التجريبي دون إضافة أموال حقيقية.'

            ELSE 'تم رفض طلب الإيداع التجريبي.'

        END

    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION finance.member_cancel_deposit_request(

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
      AND request_type='deposit'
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
        'test_deposit_cancelled',
        'payment_request',
        p_request,
        jsonb_build_object('realPayment',false)

    );

    RETURN TRUE;

END;
$$;

REVOKE ALL ON FUNCTION

finance.protect_request_policy()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.member_create_deposit_request(UUID,UUID,BIGINT),
finance.member_cancel_deposit_request(UUID,UUID)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.admin_review_deposit_request(UUID,UUID,TEXT,TEXT,TEXT)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

finance.member_create_deposit_request(UUID,UUID,BIGINT),
finance.member_cancel_deposit_request(UUID,UUID)

TO veltora_app;

GRANT EXECUTE ON FUNCTION

finance.admin_review_deposit_request(UUID,UUID,TEXT,TEXT,TEXT)

TO veltora_admin_auth;

COMMIT;