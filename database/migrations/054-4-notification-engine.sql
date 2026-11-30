BEGIN;

CREATE OR REPLACE FUNCTION membership.notify_join_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='INSERT' THEN

        INSERT INTO communication.notifications(
            user_id,title,message
        )
        SELECT
            id,
            'طلب انضمام جديد',
            'وصل طلب انضمام جديد بانتظار المراجعة.'
        FROM identity.users
        WHERE role='super_admin'
          AND status='active';

    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN

        IF NEW.status='approved' THEN

            INSERT INTO communication.notifications(
                user_id,title,message
            )
            VALUES(
                NEW.user_id,
                'تمت مراجعة طلب الانضمام',
                'تم قبول طلب الانضمام إدارياً. التسوية المالية غير مفعلة.'
            );

        ELSIF NEW.status='rejected' THEN

            INSERT INTO communication.notifications(
                user_id,title,message
            )
            VALUES(
                NEW.user_id,
                'نتيجة طلب الانضمام',
                'تم رفض الطلب. يمكنك مراجعة الإدارة.'
            );

        END IF;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER membership_join_notifications
AFTER INSERT OR UPDATE OF status
ON membership.join_requests
FOR EACH ROW
EXECUTE FUNCTION membership.notify_join_request();

CREATE OR REPLACE FUNCTION membership.admin_pending_join_count(
    p_admin UUID
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN (
        SELECT COUNT(*)
        FROM membership.join_requests
        WHERE status='pending'
    );

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_notifications(
    p_user UUID
)
RETURNS TABLE(
    notification_id UUID,
    title TEXT,
    message TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status IN ('pending','approved','active')
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN QUERY

    SELECT
        n.id,
        n.title,
        n.message,
        n.read_at,
        n.created_at

    FROM communication.notifications n
    WHERE n.user_id=p_user
    ORDER BY n.created_at DESC,n.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_mark_notification(
    p_user UUID,
    p_notification UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NOT EXISTS(
        SELECT 1
        FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status IN ('pending','approved','active')
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    UPDATE communication.notifications
    SET read_at=COALESCE(read_at,clock_timestamp())
    WHERE id=p_notification
      AND user_id=p_user;

    RETURN FOUND;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_notifications(
    p_admin UUID
)
RETURNS TABLE(
    notification_id UUID,
    title TEXT,
    message TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY

    SELECT
        n.id,
        n.title,
        n.message,
        n.read_at,
        n.created_at

    FROM communication.notifications n
    WHERE n.user_id=p_admin
    ORDER BY n.created_at DESC,n.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_mark_notification(
    p_admin UUID,
    p_notification UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    UPDATE communication.notifications
    SET read_at=COALESCE(read_at,clock_timestamp())
    WHERE id=p_notification
      AND user_id=p_admin;

    RETURN FOUND;

END;
$$;

REVOKE ALL ON TABLE communication.notifications
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
membership.notify_join_request()
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
membership.admin_pending_join_count(UUID),
communication.admin_notifications(UUID),
communication.admin_mark_notification(UUID,UUID)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
communication.member_notifications(UUID),
communication.member_mark_notification(UUID,UUID)
FROM PUBLIC,veltora_admin_auth;

GRANT USAGE ON SCHEMA communication
TO veltora_app,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
membership.admin_pending_join_count(UUID),
communication.admin_notifications(UUID),
communication.admin_mark_notification(UUID,UUID)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
communication.member_notifications(UUID),
communication.member_mark_notification(UUID,UUID)
TO veltora_app;

COMMIT;