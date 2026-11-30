BEGIN;

DO $$
DECLARE
    v_admin UUID := gen_random_uuid();
    v_member UUID := gen_random_uuid();
    v_method UUID := gen_random_uuid();
    v_secret BYTEA;
    v_step BIGINT;
    v_context RECORD;
BEGIN

    v_secret := decode(
        '01' || repeat('ab',60),
        'hex'
    );

    v_step := floor(
        extract(epoch FROM clock_timestamp()) / 30
    )::bigint;

    INSERT INTO identity.users (
        id,email,password_hash,role,status
    )
    VALUES (
        v_admin,
        v_admin::text || '@example.invalid',
        'scrypt-v1$' || repeat('0',64) || '$' || repeat('0',128),
        'admin',
        'active'
    );

    INSERT INTO identity.users (
        id,email,password_hash,role,status
    )
    VALUES (
        v_member,
        v_member::text || '@example.invalid',
        'scrypt-v1$' || repeat('0',64) || '$' || repeat('0',128),
        'member',
        'pending'
    );

    RAISE NOTICE 'PASS: Synthetic accounts created';

    IF identity.create_admin_mfa(
        v_member,
        gen_random_uuid(),
        v_secret
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Member MFA enrollment';
    END IF;

    RAISE NOTICE 'PASS: Member enrollment rejected';

    IF identity.create_admin_mfa(
        v_admin,
        v_method,
        v_secret
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'TEST FAILED: Admin enrollment';
    END IF;

    RAISE NOTICE 'PASS: Administrator MFA enrollment';

    IF identity.create_admin_mfa(
        v_admin,
        gen_random_uuid(),
        v_secret
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Duplicate enrollment';
    END IF;

    RAISE NOTICE 'PASS: Duplicate enrollment rejected';

    SELECT *
    INTO v_context
    FROM identity.get_admin_mfa_context(v_admin);

    IF v_context.status IS DISTINCT FROM 'pending'
       OR v_context.method_id IS DISTINCT FROM v_method
       OR v_context.last_accepted_step IS NOT NULL
    THEN
        RAISE EXCEPTION 'TEST FAILED: Initial MFA context';
    END IF;

    RAISE NOTICE 'PASS: Initial MFA context verified';

    IF identity.accept_admin_mfa_step(
        v_member,
        v_method,
        v_step
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Cross-account verification';
    END IF;

    RAISE NOTICE 'PASS: Cross-account verification rejected';

    IF identity.accept_admin_mfa_step(
        v_admin,
        gen_random_uuid(),
        v_step
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Invalid method';
    END IF;

    RAISE NOTICE 'PASS: Invalid method rejected';

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step - 10
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Expired step';
    END IF;

    RAISE NOTICE 'PASS: Expired step rejected';

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step + 10
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Future step';
    END IF;

    RAISE NOTICE 'PASS: Future step rejected';

    v_step := floor(
        extract(epoch FROM clock_timestamp()) / 30
    )::bigint;

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'TEST FAILED: MFA activation';
    END IF;

    RAISE NOTICE 'PASS: MFA activation';

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Replay accepted';
    END IF;

    RAISE NOTICE 'PASS: Repeated step rejected';

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step - 1
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Older step accepted';
    END IF;

    RAISE NOTICE 'PASS: Older step rejected';

    SELECT *
    INTO v_context
    FROM identity.get_admin_mfa_context(v_admin);

    IF v_context.status IS DISTINCT FROM 'active'
       OR v_context.last_accepted_step IS DISTINCT FROM v_step
    THEN
        RAISE EXCEPTION 'TEST FAILED: Active MFA context';
    END IF;

    RAISE NOTICE 'PASS: Active MFA context verified';

    IF (
        SELECT count(*)
        FROM audit.events
        WHERE actor_id = v_admin
        AND entity_id = v_method
        AND action IN (
            'admin_mfa_enrollment_started',
            'admin_mfa_activated'
        )
    ) <> 2 THEN
        RAISE EXCEPTION 'TEST FAILED: MFA audit history';
    END IF;

    RAISE NOTICE 'PASS: MFA audit history';

    IF has_table_privilege(
        'veltora_app',
        'identity.admin_mfa_methods',
        'SELECT,INSERT,UPDATE,DELETE'
    ) THEN
        RAISE EXCEPTION 'TEST FAILED: Direct MFA table access';
    END IF;

    RAISE NOTICE 'PASS: Direct MFA table access denied';

    IF has_function_privilege(
        'veltora_app',
        'identity.accept_admin_mfa_step(uuid,uuid,bigint)',
        'EXECUTE'
    ) OR has_function_privilege(
        'veltora_app',
        'identity.create_admin_mfa(uuid,uuid,bytea)',
        'EXECUTE'
    ) OR has_function_privilege(
        'veltora_app',
        'identity.get_admin_mfa_context(uuid)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'TEST FAILED: Application MFA privileges';
    END IF;

    RAISE NOTICE 'PASS: MFA functions isolated';

    UPDATE identity.users
    SET status = 'suspended'
    WHERE id = v_admin;

    IF EXISTS (
        SELECT 1
        FROM identity.get_admin_mfa_context(v_admin)
    ) THEN
        RAISE EXCEPTION 'TEST FAILED: Suspended admin access';
    END IF;

    IF identity.accept_admin_mfa_step(
        v_admin,
        v_method,
        v_step + 1
    ) IS DISTINCT FROM FALSE THEN
        RAISE EXCEPTION 'TEST FAILED: Suspended admin verification';
    END IF;

    RAISE NOTICE 'PASS: Suspended administrator rejected';

    RAISE NOTICE 'TOTAL: 17 CHECKS PASSED';

END;
$$;

ROLLBACK;