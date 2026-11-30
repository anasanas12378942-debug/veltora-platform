BEGIN;

CREATE TABLE membership.status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    previous_status TEXT NOT NULL,

    new_status TEXT NOT NULL,

    reason TEXT NOT NULL,

    changed_by UUID
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK (previous_status <> new_status),

    CHECK (
        previous_status IN (
            'pending','approved','active',
            'suspended','closed'
        )
    ),

    CHECK (
        new_status IN (
            'pending','approved','active',
            'suspended','closed'
        )
    )
);

CREATE INDEX idx_membership_history_user
ON membership.status_history(user_id,created_at DESC);

CREATE OR REPLACE FUNCTION identity.record_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN

    IF OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO membership.status_history (
            user_id,
            previous_status,
            new_status,
            reason
        )
        VALUES (
            NEW.id,
            OLD.status,
            NEW.status,
            'Account status updated'
        );

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER users_status_history
AFTER UPDATE OF status
ON identity.users
FOR EACH ROW
EXECUTE FUNCTION identity.record_status_change();

REVOKE ALL ON membership.status_history
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.record_status_change()
FROM PUBLIC,veltora_app;

COMMIT;