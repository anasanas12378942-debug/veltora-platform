BEGIN;

DO $$
DECLARE
    v_user UUID;
    v_second_user UUID;
    v_document UUID := gen_random_uuid();
    v_new_document UUID := gen_random_uuid();
    v_status RECORD;
BEGIN

    v_user := identity.register_member(
        'test-' || gen_random_uuid()::text || '@example.invalid',
        NULL,
        'scrypt-v1$' || repeat('0',64) || '$' || repeat('0',128)
    );

    v_second_user := identity.register_member(
        'test-' || gen_random_uuid()::text || '@example.invalid',
        NULL,
        'scrypt-v1$' || repeat('0',64) || '$' || repeat('0',128)
    );

    RAISE NOTICE 'PASS: Test members created';

    SELECT *
    INTO v_status
    FROM identity.get_identity_status(v_user);

    IF v_status.document_submitted IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Initial document status';
    END IF;

    RAISE NOTICE 'PASS: Initial identity status';

    IF identity.submit_identity_document(
        v_user,v_document
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'TEST FAILED: Document submission';
    END IF;

    RAISE NOTICE 'PASS: Document reference submitted';

    SELECT *
    INTO v_status
    FROM identity.get_identity_status(v_user);

    IF v_status.document_submitted IS DISTINCT FROM TRUE
       OR v_status.identity_status IS DISTINCT FROM 'pending'
    THEN
        RAISE EXCEPTION 'TEST FAILED: Review status';
    END IF;

    RAISE NOTICE 'PASS: Document pending review';

    BEGIN

        PERFORM identity.submit_identity_document(
            v_user,v_new_document
        );

        RAISE EXCEPTION 'TEST FAILED: Replacement allowed';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'DOCUMENT ALREADY UNDER REVIEW' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Replacement during review rejected';

    BEGIN

        PERFORM identity.submit_identity_document(
            v_second_user,v_document
        );

        RAISE EXCEPTION 'TEST FAILED: Duplicate document allowed';

    EXCEPTION WHEN unique_violation THEN
        NULL;

    END;

    RAISE NOTICE 'PASS: Duplicate document reference rejected';

    UPDATE identity.profiles
    SET identity_status = 'rejected',
        reviewed_at = now()
    WHERE user_id = v_user;

    IF identity.submit_identity_document(
        v_user,v_new_document
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'TEST FAILED: Resubmission';
    END IF;

    RAISE NOTICE 'PASS: Resubmission after rejection';

    UPDATE identity.profiles
    SET identity_status = 'approved',
        reviewed_at = now()
    WHERE user_id = v_user;

    BEGIN

        PERFORM identity.submit_identity_document(
            v_user,gen_random_uuid()
        );

        RAISE EXCEPTION 'TEST FAILED: Approved document replaced';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'IDENTITY ALREADY APPROVED' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Approved document protected';

    UPDATE identity.users
    SET status = 'approved'
    WHERE id = v_user;

    UPDATE identity.users
    SET status = 'active'
    WHERE id = v_user;

    BEGIN

        PERFORM identity.submit_identity_document(
            v_user,gen_random_uuid()
        );

        RAISE EXCEPTION 'TEST FAILED: Active member replacement';

    EXCEPTION WHEN raise_exception THEN

        IF SQLERRM <> 'ACCOUNT NOT ELIGIBLE' THEN
            RAISE;
        END IF;

    END;

    RAISE NOTICE 'PASS: Active account document protected';

    IF (
        SELECT count(*)
        FROM audit.events
        WHERE actor_id = v_user
        AND action = 'identity_document_submitted'
    ) <> 2 THEN
        RAISE EXCEPTION 'TEST FAILED: Identity audit history';
    END IF;

    RAISE NOTICE 'PASS: Identity audit history';

    RAISE NOTICE 'TOTAL: 10 CHECKS PASSED';

END;
$$;

ROLLBACK;