BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_complete_withdrawal(
    p_admin UUID,
    p_request UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_status TEXT;
    v_reference TEXT;
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    IF NOT EXISTS (
        SELECT 1
        FROM finance.system_settings
        WHERE id=1
          AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    PERFORM pg_advisory_xact_lock(59201);

    SELECT status INTO STRICT v_status
    FROM finance.payment_requests
    WHERE id=p_request
      AND request_type='withdrawal'
    FOR UPDATE;

    IF NOT EXISTS (
        SELECT 1
        FROM finance.withdrawal_barcodes
        WHERE request_id=p_request
    ) THEN
        RAISE EXCEPTION 'BARCODE REQUIRED';
    END IF;

    v_reference := 'TEST-WD-' || p_request::TEXT;

    IF v_status='pending' THEN
        IF finance.admin_review_withdrawal_request(
            p_admin,
            p_request,
            'approved',
            'Administrative withdrawal confirmation'
        ) IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'APPROVAL FAILED';
        END IF;

    ELSIF v_status NOT IN ('approved','settled') THEN
        RAISE EXCEPTION 'INVALID REQUEST STATUS';
    END IF;

    RETURN finance.admin_settle_test_payment(
        p_admin,
        p_request,
        v_reference
    );
END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_complete_withdrawal(UUID,UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_complete_withdrawal(UUID,UUID)
TO veltora_admin_auth;

REVOKE EXECUTE ON FUNCTION
finance.member_create_withdrawal_request(UUID,UUID,BIGINT)
FROM veltora_app;

COMMIT;