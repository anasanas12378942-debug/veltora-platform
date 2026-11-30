BEGIN;

CREATE OR REPLACE FUNCTION identity.validate_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF OLD.status = NEW.status THEN
        RETURN NEW;
    END IF;

    IF NOT (
        (OLD.status = 'pending'
            AND NEW.status IN ('approved','closed'))

        OR

        (OLD.status = 'approved'
            AND NEW.status IN ('active','suspended','closed'))

        OR

        (OLD.status = 'active'
            AND NEW.status IN ('suspended','closed'))

        OR

        (OLD.status = 'suspended'
            AND NEW.status IN ('active','closed'))
    ) THEN

        RAISE EXCEPTION 'INVALID STATUS TRANSITION';

    END IF;

    IF NEW.status IN ('approved','active') THEN

        IF NOT EXISTS (
            SELECT 1
            FROM identity.profiles p
            WHERE p.user_id = NEW.id
            AND p.identity_status = 'approved'
        ) THEN

            RAISE EXCEPTION 'IDENTITY APPROVAL REQUIRED';

        END IF;

    END IF;

    NEW.updated_at = now();

    RETURN NEW;

END;
$$;

CREATE TRIGGER users_validate_status
BEFORE UPDATE OF status
ON identity.users
FOR EACH ROW
EXECUTE FUNCTION identity.validate_status_transition();

REVOKE ALL ON FUNCTION
identity.validate_status_transition()
FROM PUBLIC,veltora_app;

COMMIT;