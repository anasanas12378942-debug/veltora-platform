BEGIN;

ALTER TABLE finance.payment_requests
ADD COLUMN review_note TEXT;

ALTER TABLE finance.payment_requests
ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE finance.payment_requests
ADD CONSTRAINT finance_request_review_note_length
CHECK (
    review_note IS NULL
    OR char_length(review_note) BETWEEN 3 AND 500
);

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
        NEW.created_at
    ) IS DISTINCT FROM (
        OLD.id,
        OLD.user_id,
        OLD.operation_key,
        OLD.request_type,
        OLD.amount_cents,
        OLD.created_at
    ) THEN

        RAISE EXCEPTION 'REQUEST DETAILS ARE IMMUTABLE';

    END IF;

    IF OLD.status<>'pending'
       OR NEW.status NOT IN ('approved','rejected','cancelled') THEN

        RAISE EXCEPTION 'INVALID REQUEST TRANSITION';

    END IF;

    IF NEW.journal_id IS NOT NULL THEN
        RAISE EXCEPTION 'SETTLEMENT DISABLED';
    END IF;

    IF NEW.status IN ('approved','rejected') THEN

        IF NEW.reviewed_by IS NULL
           OR NEW.reviewed_at IS NULL
           OR NEW.review_note IS NULL THEN

            RAISE EXCEPTION 'REVIEW DETAILS REQUIRED';

        END IF;

    END IF;

    NEW.updated_at:=clock_timestamp();

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_protect_payment_requests
BEFORE INSERT OR UPDATE OR DELETE
ON finance.payment_requests
FOR EACH ROW
EXECUTE FUNCTION finance.protect_payment_request();

CREATE OR REPLACE FUNCTION finance.member_payment_requests(
    p_user UUID
)
RETURNS TABLE(
    request_id UUID,
    request_type TEXT,
    amount_cents BIGINT,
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
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN QUERY

    SELECT
        r.id,
        r.request_type,
        r.amount_cents,
        r.status,
        r.review_note,
        r.created_at

    FROM finance.payment_requests r
    WHERE r.user_id=p_user
    ORDER BY r.created_at DESC,r.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_payment_requests(
    p_admin UUID,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
    request_id UUID,
    member_id UUID,
    request_type TEXT,
    amount_cents BIGINT,
    status TEXT,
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
        WHERE id=p_admin
          AND role='super_admin'
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    RETURN QUERY

    SELECT
        r.id,
        r.user_id,
        r.request_type,
        r.amount_cents,
        r.status,
        r.created_at

    FROM finance.payment_requests r
    ORDER BY r.created_at DESC,r.id
    LIMIT 100 OFFSET p_offset;

END;
$$;

REVOKE ALL ON FUNCTION
finance.protect_payment_request()
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.member_payment_requests(UUID)
FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.admin_payment_requests(UUID,INTEGER)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.member_payment_requests(UUID)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_payment_requests(UUID,INTEGER)
TO veltora_admin_auth;

COMMIT;