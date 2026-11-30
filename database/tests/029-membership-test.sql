BEGIN;

DO $$
DECLARE
    v_id UUID;
    v_count INTEGER;
BEGIN

    INSERT INTO identity.users (
        email,
        password_hash,
        role,
        status
    )
    VALUES (
        'test-' || gen_random_uuid()::text || '@example.invalid',
        'scrypt-v1$' || repeat('0',64) || '$' || repeat('0',128),
        'member',
        'pending'
    )
    RETURNING id INTO v_id;

    INSERT INTO identity.profiles(user_id)
    VALUES(v_id);

    RAISE NOTICE 'PASS: Pending member created';

    BEGIN

        UPDATE identity.users
        SET status = 'active'
        WHERE id = v_id;

        RAISE EXCEPTION 'TEST FAILED: Direct activation allowed';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'INVALID STATUS TRANSITION' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Direct activation rejected';

    BEGIN

        UPDATE identity.users
        SET status = 'approved'
        WHERE id = v_id;

        RAISE EXCEPTION 'TEST FAILED: Unverified identity accepted';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'IDENTITY APPROVAL REQUIRED' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Identity approval enforced';

    UPDATE identity.profiles
    SET identity_status = 'approved',
        reviewed_at = now()
    WHERE user_id = v_id;

    UPDATE identity.users
    SET status = 'approved'
    WHERE id = v_id;

    RAISE NOTICE 'PASS: Member approved';

    UPDATE identity.users
    SET status = 'active'
    WHERE id = v_id;

    RAISE NOTICE 'PASS: Member activated';

    UPDATE identity.users
    SET status = 'suspended'
    WHERE id = v_id;

    RAISE NOTICE 'PASS: Member suspended';

    UPDATE identity.users
    SET status = 'active'
    WHERE id = v_id;

    RAISE NOTICE 'PASS: Member reactivated';

    UPDATE identity.users
    SET status = 'closed'
    WHERE id = v_id;

    RAISE NOTICE 'PASS: Member closed';

    BEGIN

        UPDATE identity.users
        SET status = 'active'
        WHERE id = v_id;

        RAISE EXCEPTION 'TEST FAILED: Closed account reopened';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'INVALID STATUS TRANSITION' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Closed account cannot reopen';

    SELECT count(*)
    INTO v_count
    FROM membership.status_history
    WHERE user_id = v_id;

    IF v_count <> 5 THEN
        RAISE EXCEPTION 'TEST FAILED: Incorrect status history';
    END IF;

    RAISE NOTICE 'PASS: Complete membership status history';

    RAISE NOTICE 'TOTAL: 10 CHECKS PASSED';

END;
$$;

ROLLBACK;