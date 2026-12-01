BEGIN;

CREATE TABLE IF NOT EXISTS finance.withdrawal_barcodes (
    request_id UUID PRIMARY KEY
        REFERENCES finance.payment_requests(id),

    mime_type TEXT NOT NULL
        CHECK(mime_type IN (
            'image/jpeg',
            'image/png',
            'image/webp'
        )),

    image_bytes BYTEA NOT NULL
        CHECK(octet_length(image_bytes)
            BETWEEN 1 AND 2097152),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON finance.withdrawal_barcodes
FROM PUBLIC,veltora_app,veltora_admin_auth;

CREATE OR REPLACE FUNCTION finance.member_create_barcode_withdrawal(
    p_user UUID,
    p_operation UUID,
    p_amount BIGINT,
    p_mime TEXT,
    p_image BYTEA
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
DECLARE
    v_request UUID;
BEGIN
    IF p_image IS NULL
       OR octet_length(p_image) NOT BETWEEN 1 AND 2097152
       OR p_mime IS NULL
       OR p_mime NOT IN (
           'image/jpeg','image/png','image/webp'
       ) THEN
        RAISE EXCEPTION 'INVALID BARCODE IMAGE';
    END IF;

    v_request := finance.member_create_withdrawal_request(
        p_user,p_operation,p_amount
    );

    INSERT INTO finance.withdrawal_barcodes(
        request_id,mime_type,image_bytes
    )
    SELECT v_request,p_mime,p_image
    WHERE EXISTS (
        SELECT 1
        FROM finance.payment_requests
        WHERE id=v_request
          AND user_id=p_user
          AND status='pending'
    )
    ON CONFLICT(request_id) DO NOTHING;

    IF NOT EXISTS (
        SELECT 1
        FROM finance.withdrawal_barcodes
        WHERE request_id=v_request
          AND mime_type=p_mime
          AND image_bytes=p_image
    ) THEN
        RAISE EXCEPTION 'BARCODE CONFLICT';
    END IF;

    RETURN v_request;
END;
$function$;

CREATE OR REPLACE FUNCTION finance.admin_withdrawal_barcode(
    p_admin UUID,
    p_request UUID
)
RETURNS TABLE(
    mime_type TEXT,
    image_bytes BYTEA
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp
AS $function$
BEGIN
    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY
    SELECT b.mime_type,b.image_bytes
    FROM finance.withdrawal_barcodes b
    JOIN finance.payment_requests r
      ON r.id=b.request_id
    WHERE b.request_id=p_request
      AND r.request_type='withdrawal'
      AND r.status IN ('pending','approved');
END;
$function$;

REVOKE ALL ON FUNCTION
finance.member_create_barcode_withdrawal(
    UUID,UUID,BIGINT,TEXT,BYTEA
)
FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.admin_withdrawal_barcode(UUID,UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
finance.member_create_barcode_withdrawal(
    UUID,UUID,BIGINT,TEXT,BYTEA
)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
finance.admin_withdrawal_barcode(UUID,UUID)
TO veltora_admin_auth;

COMMIT;