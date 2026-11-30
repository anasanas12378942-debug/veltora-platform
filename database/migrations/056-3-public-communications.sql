BEGIN;

CREATE TABLE communication.announcements (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    title TEXT NOT NULL
        CHECK(length(btrim(title)) BETWEEN 3 AND 150),

    message TEXT NOT NULL
        CHECK(length(btrim(message)) BETWEEN 3 AND 10000),

    pinned BOOLEAN NOT NULL DEFAULT false,

    published BOOLEAN NOT NULL DEFAULT true,

    created_by UUID NOT NULL
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()

);

CREATE TABLE communication.public_messages (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    message TEXT NOT NULL
        CHECK(length(btrim(message)) BETWEEN 1 AND 1000),

    hidden BOOLEAN NOT NULL DEFAULT false,

    hidden_by UUID REFERENCES identity.users(id),

    hidden_at TIMESTAMPTZ,

    moderation_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(
        (
            hidden=false
            AND hidden_by IS NULL
            AND hidden_at IS NULL
            AND moderation_reason IS NULL
        )
        OR
        (
            hidden=true
            AND hidden_by IS NOT NULL
            AND hidden_at IS NOT NULL
            AND moderation_reason IS NOT NULL
        )
    )

);

CREATE INDEX public_messages_created_idx
ON communication.public_messages(created_at DESC,id);

CREATE INDEX public_messages_user_idx
ON communication.public_messages(user_id,created_at DESC);

CREATE INDEX announcements_published_idx
ON communication.announcements(pinned DESC,created_at DESC)
WHERE published=true;

CREATE OR REPLACE FUNCTION communication.admin_publish_announcement(

    p_admin UUID,
    p_title TEXT,
    p_message TEXT,
    p_pinned BOOLEAN

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    INSERT INTO communication.announcements(

        title,
        message,
        pinned,
        created_by

    )
    VALUES(

        btrim(p_title),
        btrim(p_message),
        COALESCE(p_pinned,false),
        p_admin

    )
    RETURNING id INTO v_id;

    INSERT INTO communication.notifications(

        user_id,
        title,
        message

    )
    SELECT

        id,
        'إعلان جديد من VELTORA',
        btrim(p_title)

    FROM identity.users

    WHERE role='member'
      AND status='active';

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'announcement_published',
        'announcement',
        v_id,
        jsonb_build_object(
            'pinned',COALESCE(p_pinned,false)
        )

    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_announcements(

    p_user UUID

)
RETURNS TABLE(

    announcement_id UUID,
    title TEXT,
    message TEXT,
    pinned BOOLEAN,
    created_at TIMESTAMPTZ

)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM communication.require_active_member(p_user);

    RETURN QUERY

    SELECT

        a.id,
        a.title,
        a.message,
        a.pinned,
        a.created_at

    FROM communication.announcements a

    WHERE a.published=true

    ORDER BY a.pinned DESC,a.created_at DESC,a.id

    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_announcements(

    p_admin UUID

)
RETURNS SETOF communication.announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY

    SELECT a.*

    FROM communication.announcements a

    ORDER BY a.created_at DESC,a.id

    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_update_announcement(

    p_admin UUID,
    p_announcement UUID,
    p_pinned BOOLEAN,
    p_published BOOLEAN

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_pinned IS NULL OR p_published IS NULL THEN
        RAISE EXCEPTION 'INVALID SETTINGS';
    END IF;

    UPDATE communication.announcements

    SET pinned=p_pinned,
        published=p_published

    WHERE id=p_announcement;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'announcement_updated',
        'announcement',
        p_announcement,
        jsonb_build_object(
            'pinned',p_pinned,
            'published',p_published
        )

    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_send_public_message(

    p_user UUID,
    p_message TEXT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_id UUID;
BEGIN

    PERFORM communication.require_active_member(p_user);

    IF p_message IS NULL
       OR length(btrim(p_message)) NOT BETWEEN 1 AND 1000 THEN

        RAISE EXCEPTION 'INVALID MESSAGE';

    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('public-chat:'||p_user::TEXT,0)
    );

    IF EXISTS(

        SELECT 1

        FROM communication.public_messages

        WHERE user_id=p_user
          AND created_at>clock_timestamp()-INTERVAL '5 seconds'

    ) THEN

        RAISE EXCEPTION 'MESSAGE RATE LIMIT';

    END IF;

    IF (

        SELECT COUNT(*)

        FROM communication.public_messages

        WHERE user_id=p_user
          AND created_at>clock_timestamp()-INTERVAL '1 hour'

    )>=60 THEN

        RAISE EXCEPTION 'HOURLY MESSAGE LIMIT';

    END IF;

    IF EXISTS(

        SELECT 1

        FROM communication.public_messages

        WHERE user_id=p_user
          AND message=btrim(p_message)
          AND created_at>clock_timestamp()-INTERVAL '1 minute'

    ) THEN

        RAISE EXCEPTION 'DUPLICATE MESSAGE';

    END IF;

    INSERT INTO communication.public_messages(

        user_id,
        message

    )
    VALUES(

        p_user,
        btrim(p_message)

    )
    RETURNING id INTO v_id;

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_public_messages(

    p_user UUID

)
RETURNS TABLE(

    message_id UUID,
    sender_label TEXT,
    own_message BOOLEAN,
    message TEXT,
    created_at TIMESTAMPTZ

)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM communication.require_active_member(p_user);

    RETURN QUERY

    SELECT

        m.id,

        'Member-'||upper(
            left(md5(m.user_id::TEXT),12)
        ),

        m.user_id=p_user,

        m.message,

        m.created_at

    FROM communication.public_messages m

    WHERE m.hidden=false

    ORDER BY m.created_at DESC,m.id

    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_public_messages(

    p_admin UUID

)
RETURNS SETOF communication.public_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN QUERY

    SELECT m.*

    FROM communication.public_messages m

    ORDER BY m.created_at DESC,m.id

    LIMIT 200;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_hide_public_message(

    p_admin UUID,
    p_message UUID,
    p_reason TEXT

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_reason IS NULL
       OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN

        RAISE EXCEPTION 'INVALID MODERATION REASON';

    END IF;

    UPDATE communication.public_messages

    SET hidden=true,
        hidden_by=p_admin,
        hidden_at=clock_timestamp(),
        moderation_reason=btrim(p_reason)

    WHERE id=p_message
      AND hidden=false;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'public_message_hidden',
        'public_message',
        p_message,
        jsonb_build_object(
            'reason',btrim(p_reason)
        )

    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION communication.protect_public_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='DELETE' THEN

        RAISE EXCEPTION 'MESSAGE DELETION FORBIDDEN';

    END IF;

    IF OLD.hidden=true
       OR NEW.hidden=false
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.message IS DISTINCT FROM OLD.message
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN

        RAISE EXCEPTION 'INVALID MESSAGE MODIFICATION';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER public_message_protection

BEFORE UPDATE OR DELETE
ON communication.public_messages

FOR EACH ROW

EXECUTE FUNCTION communication.protect_public_message();

REVOKE ALL ON TABLE

communication.announcements,
communication.public_messages

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.protect_public_message()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.member_announcements(UUID),
communication.member_send_public_message(UUID,TEXT),
communication.member_public_messages(UUID)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.admin_publish_announcement(UUID,TEXT,TEXT,BOOLEAN),
communication.admin_announcements(UUID),
communication.admin_update_announcement(UUID,UUID,BOOLEAN,BOOLEAN),
communication.admin_public_messages(UUID),
communication.admin_hide_public_message(UUID,UUID,TEXT)

FROM PUBLIC,veltora_app;

GRANT USAGE ON SCHEMA communication
TO veltora_app,veltora_admin_auth;

GRANT EXECUTE ON FUNCTION

communication.member_announcements(UUID),
communication.member_send_public_message(UUID,TEXT),
communication.member_public_messages(UUID)

TO veltora_app;

GRANT EXECUTE ON FUNCTION

communication.admin_publish_announcement(UUID,TEXT,TEXT,BOOLEAN),
communication.admin_announcements(UUID),
communication.admin_update_announcement(UUID,UUID,BOOLEAN,BOOLEAN),
communication.admin_public_messages(UUID),
communication.admin_hide_public_message(UUID,UUID,TEXT)

TO veltora_admin_auth;

COMMIT;