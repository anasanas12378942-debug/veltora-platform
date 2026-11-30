CREATE OR REPLACE FUNCTION membership.member_join_status(p_user uuid)
 RETURNS TABLE(request_id uuid, amount_cents bigint, fee_cents bigint, net_cents bigint, status text, review_note text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users AS u
        WHERE id=p_user
          AND role='member'
          AND u.status IN ('pending','approved','active')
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
$function$
;
