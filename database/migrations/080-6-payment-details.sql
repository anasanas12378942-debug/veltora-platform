BEGIN;

CREATE OR REPLACE FUNCTION finance.admin_payment_details(
    p_admin UUID,
    p_offset INTEGER DEFAULT 0
)
RETURNS TABLE(
    request_id UUID,
    member_id UUID,
    request_type TEXT,
    amount_cents BIGINT,
    status TEXT,
    created_at TIMESTAMPTZ,
    fee_cents BIGINT,
    net_cents BIGINT,
    has_barcode BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    IF p_offset IS NULL
       OR p_offset NOT BETWEEN 0 AND 1000000 THEN
        RAISE EXCEPTION 'INVALID OFFSET';
    END IF;

    RETURN QUERY
    SELECT
        r.id,
        r.user_id,
        r.request_type,
        r.amount_cents,
        r.status,
        r.created_at,
        r.withdrawal_fee_cents,
        r.withdrawal_net_cents,
        EXISTS(
            SELECT 1
            FROM finance.withdrawal_barcodes b
            WHERE b.request_id=r.id
        )
    FROM finance.payment_requests r
    ORDER BY r.created_at DESC,r.id
    LIMIT 100 OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION
finance.admin_payment_details(UUID,INTEGER)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_payment_details(UUID,INTEGER)
TO veltora_admin_auth;

COMMIT;