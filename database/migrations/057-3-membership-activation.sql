BEGIN;

ALTER TABLE membership.join_requests
ADD COLUMN policy_id UUID
REFERENCES finance.policy_versions(id);

UPDATE membership.join_requests
SET policy_id=(
    SELECT id
    FROM finance.policy_versions
    WHERE version=1
)
WHERE policy_id IS NULL;

ALTER TABLE membership.join_requests
ALTER COLUMN policy_id SET NOT NULL;

CREATE OR REPLACE FUNCTION membership.bind_join_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_policy finance.policy_versions%ROWTYPE;
BEGIN

    IF TG_OP='UPDATE' THEN

        IF NEW.policy_id IS DISTINCT FROM OLD.policy_id THEN
            RAISE EXCEPTION 'JOIN POLICY IS IMMUTABLE';
        END IF;

        IF NEW.status='approved'
           AND OLD.status='pending' THEN

            IF NEW.payment_reference IS NULL
               OR NEW.payment_reference
                  !~ '^TEST-[A-Za-z0-9_-]{6,190}$' THEN

                RAISE EXCEPTION 'VALID TEST REFERENCE REQUIRED';

            END IF;

        END IF;

        RETURN NEW;

    END IF;

    SELECT p.*
    INTO STRICT v_policy
    FROM finance.active_policy a
    JOIN finance.policy_versions p
      ON p.id=a.policy_id
    WHERE a.id=1;

    IF v_policy.real_payments_enabled THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;

    IF NEW.amount_cents<>v_policy.membership_amount_cents
       OR v_policy.membership_fee_bps<>1000 THEN

        RAISE EXCEPTION 'JOIN POLICY MISMATCH';

    END IF;

    NEW.policy_id:=v_policy.id;

    RETURN NEW;

END;
$$;

CREATE TRIGGER membership_bind_join_policy

BEFORE INSERT OR UPDATE
ON membership.join_requests

FOR EACH ROW

EXECUTE FUNCTION membership.bind_join_policy();

CREATE OR REPLACE FUNCTION membership.protect_member_activation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.role<>'member'
       OR NEW.status<>'active'
       OR OLD.status='active' THEN

        RETURN NEW;

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM identity.profiles

        WHERE user_id=NEW.id
          AND identity_status='approved'

    ) THEN

        RAISE EXCEPTION 'IDENTITY APPROVAL REQUIRED';

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM membership.join_requests r

        JOIN finance.policy_versions p
          ON p.id=r.policy_id

        WHERE r.user_id=NEW.id
          AND r.status='approved'
          AND r.payment_reference
              ~ '^TEST-[A-Za-z0-9_-]{6,190}$'
          AND r.amount_cents=p.membership_amount_cents
          AND r.fee_cents=5000
          AND r.net_cents=45000
          AND p.real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'APPROVED TEST MEMBERSHIP REQUIRED';

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM finance.system_settings

        WHERE id=1
          AND real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'TEST MODE REQUIRED';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER membership_activation_guard

BEFORE UPDATE OF status
ON identity.users

FOR EACH ROW

EXECUTE FUNCTION membership.protect_member_activation();

CREATE OR REPLACE FUNCTION membership.notify_member_activation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.role='member'
       AND NEW.status='active'
       AND OLD.status IS DISTINCT FROM NEW.status THEN

        INSERT INTO communication.notifications(

            user_id,
            title,
            message

        )
        VALUES(

            NEW.id,
            'تم تفعيل عضويتك',
            'تم تفعيل عضويتك ضمن البيئة الاختبارية لمنصة VELTORA.'

        );

        INSERT INTO audit.events(

            actor_id,
            action,
            entity_type,
            entity_id,
            metadata

        )
        VALUES(

            NEW.id,
            'test_membership_activated',
            'member',
            NEW.id,
            jsonb_build_object(

                'previousStatus',OLD.status,
                'newStatus',NEW.status,
                'realPaymentsEnabled',false,
                'financialSettlement',false

            )

        );

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER membership_activation_notification

AFTER UPDATE OF status
ON identity.users

FOR EACH ROW

EXECUTE FUNCTION membership.notify_member_activation();

REVOKE ALL ON FUNCTION

membership.bind_join_policy(),
membership.protect_member_activation(),
membership.notify_member_activation()

FROM PUBLIC,veltora_app,veltora_admin_auth;

DO $$
BEGIN

    IF EXISTS(

        SELECT 1

        FROM membership.join_requests

        WHERE policy_id IS NULL

    ) THEN

        RAISE EXCEPTION 'MISSING JOIN POLICY';

    END IF;

    IF NOT EXISTS(

        SELECT 1

        FROM finance.system_settings

        WHERE id=1
          AND real_payments_enabled=false

    ) THEN

        RAISE EXCEPTION 'REAL PAYMENTS MUST REMAIN DISABLED';

    END IF;

END;
$$;

COMMIT;