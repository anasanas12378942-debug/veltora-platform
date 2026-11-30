BEGIN;

CREATE TABLE membership.join_requests (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    amount_cents BIGINT NOT NULL DEFAULT 50000
        CHECK(amount_cents=50000),

    fee_cents BIGINT GENERATED ALWAYS AS
        (amount_cents/10) STORED,

    net_cents BIGINT GENERATED ALWAYS AS
        (amount_cents-amount_cents/10) STORED,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','approved','rejected')),

    payment_reference TEXT UNIQUE,

    reviewed_by UUID
        REFERENCES identity.users(id),

    reviewed_at TIMESTAMPTZ,

    review_note TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(
        status<>'approved'
        OR (
            payment_reference IS NOT NULL
            AND reviewed_by IS NOT NULL
            AND reviewed_at IS NOT NULL
        )
    ),

    CHECK(
        status<>'rejected'
        OR (
            reviewed_by IS NOT NULL
            AND reviewed_at IS NOT NULL
        )
    )
);

CREATE UNIQUE INDEX membership_single_join_request
ON membership.join_requests(user_id)
WHERE status IN ('pending','approved');

CREATE INDEX membership_pending_join_requests
ON membership.join_requests(created_at)
WHERE status='pending';

CREATE OR REPLACE FUNCTION membership.protect_join_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'JOIN REQUEST DELETION FORBIDDEN';
    END IF;

    IF TG_OP='INSERT' THEN

        IF NEW.status<>'pending'
           OR NEW.reviewed_by IS NOT NULL
           OR NEW.reviewed_at IS NOT NULL
           OR NEW.payment_reference IS NOT NULL THEN

            RAISE EXCEPTION 'INVALID NEW JOIN REQUEST';

        END IF;

        RETURN NEW;

    END IF;

    IF OLD.status<>'pending'
       OR NEW.status NOT IN ('approved','rejected') THEN

        RAISE EXCEPTION 'INVALID JOIN REQUEST TRANSITION';

    END IF;

    IF (
        NEW.id,
        NEW.user_id,
        NEW.amount_cents,
        NEW.created_at
    ) IS DISTINCT FROM (
        OLD.id,
        OLD.user_id,
        OLD.amount_cents,
        OLD.created_at
    ) THEN

        RAISE EXCEPTION 'JOIN REQUEST DETAILS IMMUTABLE';

    END IF;

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=NEW.reviewed_by
          AND role='super_admin'
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'SUPER ADMIN REQUIRED';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER membership_protect_join_request
BEFORE INSERT OR UPDATE OR DELETE
ON membership.join_requests
FOR EACH ROW
EXECUTE FUNCTION membership.protect_join_request();

CREATE OR REPLACE FUNCTION membership.submit_join_request(
    p_user UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    PERFORM 1
    FROM identity.users u
    JOIN identity.profiles p
      ON p.user_id=u.id
    WHERE u.id=p_user
      AND u.role='member'
      AND u.status IN ('pending','approved')
      AND p.identity_status='approved'
    FOR UPDATE OF u;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'IDENTITY APPROVAL REQUIRED';
    END IF;

    SELECT id INTO v_id
    FROM membership.join_requests
    WHERE user_id=p_user
      AND status IN ('pending','approved');

    IF FOUND THEN
        RETURN v_id;
    END IF;

    INSERT INTO membership.join_requests(user_id)
    VALUES(p_user)
    RETURNING id INTO v_id;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id
    )
    VALUES(
        p_user,
        'join_request_submitted',
        'join_request',
        v_id
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION membership.admin_join_requests(
    p_admin UUID,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
    request_id UUID,
    member_id UUID,
    email TEXT,
    phone TEXT,
    amount_cents BIGINT,
    fee_cents BIGINT,
    net_cents BIGINT,
    status TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    RETURN QUERY

    SELECT
        r.id,
        r.user_id,
        u.email,
        u.phone,
        r.amount_cents,
        r.fee_cents,
        r.net_cents,
        r.status,
        r.created_at

    FROM membership.join_requests r

    JOIN identity.users u
      ON u.id=r.user_id

    ORDER BY
        CASE WHEN r.status='pending' THEN 0 ELSE 1 END,
        r.created_at DESC,
        r.id

    LIMIT 100 OFFSET p_offset;

END;
$$;

CREATE OR REPLACE FUNCTION membership.member_join_status(
    p_user UUID
)
RETURNS TABLE(
    request_id UUID,
    amount_cents BIGINT,
    fee_cents BIGINT,
    net_cents BIGINT,
    status TEXT,
    review_note TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status IN ('pending','approved','active')
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN QUERY

    SELECT
        r.id,
        r.amount_cents,
        r.fee_cents,
        r.net_cents,
        r.status,
        r.review_note,
        r.created_at

    FROM membership.join_requests r
    WHERE r.user_id=p_user
    ORDER BY r.created_at DESC,r.id
    LIMIT 1;

END;
$$;

CREATE OR REPLACE FUNCTION membership.admin_review_join_request(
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
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_decision IS NULL
       OR p_decision NOT IN ('approved','rejected')
       OR COALESCE(char_length(trim(p_note)),0)
          NOT BETWEEN 3 AND 500 THEN

        RAISE EXCEPTION 'INVALID REVIEW';

    END IF;

    IF p_decision='approved' THEN

        IF COALESCE(char_length(trim(p_reference)),0)
           NOT BETWEEN 3 AND 200 THEN

            RAISE EXCEPTION 'PAYMENT REFERENCE REQUIRED';

        END IF;

    END IF;

    SELECT user_id INTO v_user
    FROM membership.join_requests
    WHERE id=p_request
      AND status='pending';

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    PERFORM 1
    FROM identity.users
    WHERE id=v_user
      AND role='member'
      AND status IN ('pending','approved')
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF p_decision='approved'
       AND NOT EXISTS(
           SELECT 1
           FROM identity.profiles
           WHERE user_id=v_user
             AND identity_status='approved'
       ) THEN

        RAISE EXCEPTION 'IDENTITY APPROVAL REQUIRED';

    END IF;

    UPDATE membership.join_requests
    SET
        status=p_decision,
        payment_reference=CASE
            WHEN p_decision='approved'
            THEN trim(p_reference)
            ELSE NULL
        END,
        reviewed_by=p_admin,
        reviewed_at=clock_timestamp(),
        review_note=trim(p_note)
    WHERE id=p_request
      AND status='pending';

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        p_admin,
        'join_request_reviewed',
        'join_request',
        p_request,
        jsonb_build_object(
            'decision',p_decision,
            'settlementEnabled',false
        )
    );

    RETURN TRUE;

END;
$$;

REVOKE ALL ON TABLE membership.join_requests
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
membership.protect_join_request()
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
membership.submit_join_request(UUID),
membership.member_join_status(UUID)
FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION
membership.admin_join_requests(UUID,INTEGER),
membership.admin_review_join_request(UUID,UUID,TEXT,TEXT,TEXT)
FROM PUBLIC,veltora_app;

GRANT USAGE ON SCHEMA membership
TO veltora_app,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
membership.submit_join_request(UUID),
membership.member_join_status(UUID)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
membership.admin_join_requests(UUID,INTEGER),
membership.admin_review_join_request(UUID,UUID,TEXT,TEXT,TEXT)
TO veltora_admin_auth;

COMMIT;