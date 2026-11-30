BEGIN;

DO $$
DECLARE
    v_admin UUID;
    v_member UUID;
    v_request UUID;
    v_changed BOOLEAN;
    v_reference TEXT;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM finance.system_settings
        WHERE id=1
          AND real_payments_enabled=false
    ) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    SELECT id INTO STRICT v_admin
    FROM identity.users
    WHERE role='super_admin'
      AND status='active';

    SELECT u.id INTO STRICT v_member
    FROM identity.users u
    JOIN identity.profiles p ON p.user_id=u.id
    WHERE u.role='member'
      AND u.status='approved'
      AND p.identity_status='approved';

    v_request := membership.submit_join_request(v_member);

    v_reference := 'TEST-' ||
        replace(gen_random_uuid()::text,'-','');

    SELECT membership.admin_review_join_request(
        v_admin,
        v_request,
        'approved',
        v_reference,
        'Local membership integration test'
    ) INTO v_changed;

    IF v_changed IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'MEMBERSHIP APPROVAL FAILED';
    END IF;

    RAISE NOTICE 'PASSED: Test membership approved';

    SELECT identity.admin_change_member_status(
        v_admin,
        v_member,
        'approved',
        'active',
        'Local account activation test'
    ) INTO v_changed;

    IF v_changed IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'ACTIVATION FAILED';
    END IF;

    RAISE NOTICE 'PASSED: Account activated';

END;
$$;

COMMIT;

SELECT
    u.status AS account_status,
    p.identity_status,
    j.status AS membership_status,
    j.amount_cents / 100.0 AS subscription_usd,
    j.fee_cents / 100.0 AS fee_usd,
    j.net_cents / 100.0 AS net_usd
FROM identity.users u
JOIN identity.profiles p ON p.user_id=u.id
JOIN membership.join_requests j ON j.user_id=u.id
WHERE u.role='member'
  AND u.status='active';