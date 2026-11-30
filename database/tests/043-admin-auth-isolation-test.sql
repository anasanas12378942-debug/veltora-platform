DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM pg_roles
        WHERE rolname = 'veltora_admin_auth'
        AND (
            rolsuper
            OR rolcreatedb
            OR rolcreaterole
            OR rolreplication
            OR rolbypassrls
            OR rolinherit
        )
    ) THEN
        RAISE EXCEPTION 'UNSAFE ADMIN AUTH ROLE';
    END IF;

    RAISE NOTICE 'PASS: Restricted administrator database role';

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'identity'
        AND p.proname IN (
            'get_admin_login_context',
            'get_admin_context',
            'get_admin_mfa_context',
            'accept_admin_mfa_step',
            'create_admin_mfa'
        )
        AND has_function_privilege(
            'veltora_app',
            p.oid,
            'EXECUTE'
        )
    ) THEN
        RAISE EXCEPTION 'MEMBER APPLICATION HAS ADMIN ACCESS';
    END IF;

    RAISE NOTICE 'PASS: Member application isolated';

    IF EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n
            ON n.oid = c.relnamespace
        WHERE n.nspname IN (
            'identity',
            'membership',
            'tasks',
            'market',
            'projects',
            'finance',
            'communication',
            'audit',
            'security'
        )
        AND c.relkind IN ('r','p','v','m')
        AND has_table_privilege(
            'veltora_admin_auth',
            c.oid,
            'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'
        )
    ) THEN
        RAISE EXCEPTION 'DIRECT TABLE ACCESS DETECTED';
    END IF;

    RAISE NOTICE 'PASS: Direct table access denied';

    IF (
        SELECT count(*)
        FROM pg_proc p
        JOIN pg_namespace n
            ON n.oid = p.pronamespace
        WHERE n.nspname = 'identity'
        AND has_function_privilege(
            'veltora_admin_auth',
            p.oid,
            'EXECUTE'
        )
    ) <> 4 THEN
        RAISE EXCEPTION 'UNEXPECTED ADMIN AUTH PERMISSIONS';
    END IF;

    RAISE NOTICE 'PASS: Exactly four authentication functions allowed';

    IF has_function_privilege(
        'veltora_admin_auth',
        'identity.create_admin_mfa(uuid,uuid,bytea)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'UNAUTHORIZED MFA ENROLLMENT ACCESS';
    END IF;

    RAISE NOTICE 'PASS: MFA enrollment restricted';

    IF pg_has_role(
        'veltora_app',
        'veltora_admin_auth',
        'MEMBER'
    ) OR pg_has_role(
        'veltora_admin_auth',
        'veltora_app',
        'MEMBER'
    ) THEN
        RAISE EXCEPTION 'ROLE MEMBERSHIP ISOLATION FAILED';
    END IF;

    RAISE NOTICE 'PASS: Database roles separated';

    RAISE NOTICE 'TOTAL: 6 CHECKS PASSED';

END;
$$;