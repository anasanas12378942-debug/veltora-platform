BEGIN;

ALTER TABLE communication.support_tickets

ADD COLUMN updated_at TIMESTAMPTZ
NOT NULL DEFAULT now();

CREATE INDEX support_tickets_user_idx
ON communication.support_tickets(user_id,created_at DESC);

CREATE INDEX support_messages_ticket_idx
ON communication.support_messages(ticket_id,created_at,id);

CREATE OR REPLACE FUNCTION communication.require_active_member(
    p_user UUID
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM 1
    FROM identity.users
    WHERE id=p_user
      AND role='member'
      AND status='active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';
    END IF;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_create_ticket(

    p_user UUID,
    p_subject TEXT,
    p_message TEXT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_ticket UUID;
BEGIN

    PERFORM communication.require_active_member(p_user);

    IF p_subject IS NULL
       OR length(btrim(p_subject)) NOT BETWEEN 3 AND 150
       OR p_message IS NULL
       OR length(btrim(p_message)) NOT BETWEEN 3 AND 4000 THEN

        RAISE EXCEPTION 'INVALID TICKET';

    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('support:'||p_user::TEXT,0)
    );

    IF (
        SELECT COUNT(*)
        FROM communication.support_tickets
        WHERE user_id=p_user
          AND status IN ('open','pending')
    )>=5 THEN

        RAISE EXCEPTION 'OPEN TICKET LIMIT REACHED';

    END IF;

    INSERT INTO communication.support_tickets(
        user_id,subject,status
    )
    VALUES(
        p_user,btrim(p_subject),'open'
    )
    RETURNING id INTO v_ticket;

    INSERT INTO communication.support_messages(
        ticket_id,sender_id,message
    )
    VALUES(
        v_ticket,p_user,btrim(p_message)
    );

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    SELECT
        id,
        'طلب دعم فني جديد',
        'تم فتح تذكرة دعم فني جديدة.'
    FROM identity.users
    WHERE role='super_admin'
      AND status='active';

    RETURN v_ticket;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_list_tickets(
    p_user UUID
)
RETURNS SETOF communication.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM communication.require_active_member(p_user);

    RETURN QUERY

    SELECT t.*
    FROM communication.support_tickets t
    WHERE t.user_id=p_user
    ORDER BY t.updated_at DESC,t.id
    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_ticket_messages(

    p_user UUID,
    p_ticket UUID,
    p_offset INTEGER DEFAULT 0

)
RETURNS TABLE(

    message_id UUID,
    sender_role TEXT,
    message TEXT,
    created_at TIMESTAMPTZ

)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM communication.require_active_member(p_user);

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    IF NOT EXISTS(

        SELECT 1
        FROM communication.support_tickets
        WHERE id=p_ticket
          AND user_id=p_user

    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN QUERY

    SELECT
        m.id,
        CASE
            WHEN m.sender_id=p_user THEN 'member'
            ELSE 'administration'
        END,
        m.message,
        m.created_at

    FROM communication.support_messages m

    WHERE m.ticket_id=p_ticket

    ORDER BY m.created_at DESC,m.id

    LIMIT 100 OFFSET p_offset;

END;
$$;

CREATE OR REPLACE FUNCTION communication.member_reply(

    p_user UUID,
    p_ticket UUID,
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
       OR length(btrim(p_message)) NOT BETWEEN 1 AND 4000 THEN

        RAISE EXCEPTION 'INVALID MESSAGE';

    END IF;

    PERFORM 1
    FROM communication.support_tickets
    WHERE id=p_ticket
      AND user_id=p_user
      AND status IN ('open','pending')
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'TICKET UNAVAILABLE';

    END IF;

    INSERT INTO communication.support_messages(
        ticket_id,sender_id,message
    )
    VALUES(
        p_ticket,p_user,btrim(p_message)
    )
    RETURNING id INTO v_id;

    UPDATE communication.support_tickets
    SET status='open',
        updated_at=clock_timestamp()
    WHERE id=p_ticket;

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    SELECT
        id,
        'رسالة دعم جديدة',
        'وصل رد جديد من أحد الأعضاء.'
    FROM identity.users
    WHERE role='super_admin'
      AND status='active';

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_list_tickets(

    p_admin UUID,
    p_offset INTEGER DEFAULT 0

)
RETURNS SETOF communication.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    RETURN QUERY

    SELECT t.*
    FROM communication.support_tickets t

    ORDER BY
        CASE t.status
            WHEN 'open' THEN 0
            WHEN 'pending' THEN 1
            ELSE 2
        END,
        t.updated_at DESC,
        t.id

    LIMIT 100 OFFSET p_offset;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_ticket_messages(

    p_admin UUID,
    p_ticket UUID,
    p_offset INTEGER DEFAULT 0

)
RETURNS TABLE(

    message_id UUID,
    sender_role TEXT,
    message TEXT,
    created_at TIMESTAMPTZ

)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    RETURN QUERY

    SELECT
        m.id,
        CASE
            WHEN m.sender_id=t.user_id THEN 'member'
            ELSE 'administration'
        END,
        m.message,
        m.created_at

    FROM communication.support_messages m

    JOIN communication.support_tickets t
      ON t.id=m.ticket_id

    WHERE m.ticket_id=p_ticket

    ORDER BY m.created_at DESC,m.id

    LIMIT 100 OFFSET p_offset;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_reply(

    p_admin UUID,
    p_ticket UUID,
    p_message TEXT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_user UUID;
    v_id UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    IF p_message IS NULL
       OR length(btrim(p_message)) NOT BETWEEN 1 AND 4000 THEN

        RAISE EXCEPTION 'INVALID MESSAGE';

    END IF;

    SELECT user_id INTO v_user

    FROM communication.support_tickets

    WHERE id=p_ticket
      AND status IN ('open','pending')

    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'TICKET UNAVAILABLE';

    END IF;

    INSERT INTO communication.support_messages(
        ticket_id,sender_id,message
    )
    VALUES(
        p_ticket,p_admin,btrim(p_message)
    )
    RETURNING id INTO v_id;

    UPDATE communication.support_tickets
    SET status='pending',
        updated_at=clock_timestamp()
    WHERE id=p_ticket;

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    VALUES(
        v_user,
        'رد من الدعم الفني',
        'وصل رد جديد من إدارة VELTORA.'
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION communication.admin_close_ticket(

    p_admin UUID,
    p_ticket UUID

)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_user UUID;
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    UPDATE communication.support_tickets

    SET status='closed',
        updated_at=clock_timestamp()

    WHERE id=p_ticket
      AND status IN ('open','pending')

    RETURNING user_id INTO v_user;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    VALUES(
        v_user,
        'إغلاق تذكرة الدعم',
        'تم إغلاق تذكرة الدعم الفني الخاصة بك.'
    );

    INSERT INTO audit.events(
        actor_id,action,entity_type,entity_id,metadata
    )
    VALUES(
        p_admin,
        'support_ticket_closed',
        'support_ticket',
        p_ticket,
        jsonb_build_object('memberId',v_user)
    );

    RETURN TRUE;

END;
$$;

CREATE OR REPLACE FUNCTION communication.protect_support_messages()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    RAISE EXCEPTION 'SUPPORT MESSAGES ARE IMMUTABLE';

END;
$$;

CREATE TRIGGER support_message_protection

BEFORE UPDATE OR DELETE
ON communication.support_messages

FOR EACH ROW

EXECUTE FUNCTION communication.protect_support_messages();

REVOKE ALL ON TABLE

communication.support_tickets,
communication.support_messages

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.require_active_member(UUID),
communication.protect_support_messages()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.member_create_ticket(UUID,TEXT,TEXT),
communication.member_list_tickets(UUID),
communication.member_ticket_messages(UUID,UUID,INTEGER),
communication.member_reply(UUID,UUID,TEXT)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

communication.admin_list_tickets(UUID,INTEGER),
communication.admin_ticket_messages(UUID,UUID,INTEGER),
communication.admin_reply(UUID,UUID,TEXT),
communication.admin_close_ticket(UUID,UUID)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

communication.member_create_ticket(UUID,TEXT,TEXT),
communication.member_list_tickets(UUID),
communication.member_ticket_messages(UUID,UUID,INTEGER),
communication.member_reply(UUID,UUID,TEXT)

TO veltora_app;

GRANT EXECUTE ON FUNCTION

communication.admin_list_tickets(UUID,INTEGER),
communication.admin_ticket_messages(UUID,UUID,INTEGER),
communication.admin_reply(UUID,UUID,TEXT),
communication.admin_close_ticket(UUID,UUID)

TO veltora_admin_auth;

COMMIT;