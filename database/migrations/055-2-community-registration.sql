BEGIN;

CREATE OR REPLACE FUNCTION community.register_with_invitation(

    p_email TEXT,
    p_phone TEXT,
    p_password_hash TEXT,
    p_invitation TEXT

)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_member UUID;
    v_inviter UUID;

BEGIN

    PERFORM pg_advisory_xact_lock(55001);

    IF p_invitation IS NOT NULL
       AND btrim(p_invitation)<>'' THEN

        IF upper(btrim(p_invitation))
           !~ '^[A-F0-9]{32}$' THEN

            RAISE EXCEPTION 'INVALID INVITATION';

        END IF;

        SELECT c.user_id
        INTO v_inviter

        FROM community.invitation_codes c

        JOIN identity.users u
          ON u.id=c.user_id

        WHERE c.code=upper(btrim(p_invitation))
          AND u.role='member'
          AND u.status='active'

        FOR SHARE OF u;

        IF v_inviter IS NULL THEN

            RAISE EXCEPTION 'INVALID INVITATION';

        END IF;

    END IF;

    v_member:=identity.register_member(
        p_email,
        p_phone,
        p_password_hash
    );

    IF v_inviter IS NOT NULL THEN

        INSERT INTO community.team_members(
            inviter_id,
            member_id
        )
        VALUES(
            v_inviter,
            v_member
        );

        INSERT INTO audit.events(
            actor_id,
            action,
            entity_type,
            entity_id,
            metadata
        )
        VALUES(
            v_member,
            'community_invitation_registered',
            'member',
            v_member,
            jsonb_build_object(
                'inviterId',v_inviter,
                'financialEffect',false
            )
        );

    END IF;

    RETURN v_member;

END;
$$;

CREATE OR REPLACE FUNCTION community.admin_record_activity(

    p_admin UUID,
    p_member UUID,
    p_type TEXT,
    p_points INTEGER,
    p_reference TEXT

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

    IF p_type IS NULL OR p_type NOT IN(
        'participation',
        'consistency',
        'verified_service'
    ) THEN

        RAISE EXCEPTION 'INVALID ACTIVITY TYPE';

    END IF;

    IF p_points IS NULL
       OR p_points<1
       OR p_points>100 THEN

        RAISE EXCEPTION 'INVALID POINTS';

    END IF;

    IF p_reference IS NULL
       OR length(btrim(p_reference))<5
       OR length(btrim(p_reference))>500 THEN

        RAISE EXCEPTION 'INVALID REFERENCE';

    END IF;

    PERFORM 1

    FROM identity.users

    WHERE id=p_member
      AND role='member'
      AND status='active'

    FOR SHARE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'INVALID MEMBER';

    END IF;

    INSERT INTO community.activity_records(

        user_id,
        activity_type,
        points,
        reference,
        verified_by

    )
    VALUES(

        p_member,
        p_type,
        p_points,
        btrim(p_reference),
        p_admin

    )
    RETURNING id INTO v_id;

    INSERT INTO audit.events(

        actor_id,
        action,
        entity_type,
        entity_id,
        metadata

    )
    VALUES(

        p_admin,
        'community_activity_verified',
        'activity',
        v_id,
        jsonb_build_object(
            'memberId',p_member,
            'activityType',p_type,
            'points',p_points,
            'financialSettlement',false
        )

    );

    INSERT INTO communication.notifications(
        user_id,title,message
    )
    VALUES(
        p_member,
        'تحديث VELTORA POWER',
        'تم توثيق نقاط نشاط جديدة لحسابك.'
    );

    RETURN v_id;

END;
$$;

CREATE OR REPLACE FUNCTION community.admin_activity_history(

    p_admin UUID

)
RETURNS TABLE(

    activity_id UUID,
    member_id UUID,
    activity_type TEXT,
    points INTEGER,
    reference TEXT,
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

        a.id,
        a.user_id,
        a.activity_type,
        a.points,
        a.reference,
        a.created_at

    FROM community.activity_records a

    ORDER BY a.created_at DESC,a.id

    LIMIT 100;

END;
$$;

REVOKE ALL ON FUNCTION

community.register_with_invitation(TEXT,TEXT,TEXT,TEXT)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

community.admin_record_activity(UUID,UUID,TEXT,INTEGER,TEXT),
community.admin_activity_history(UUID)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

community.register_with_invitation(TEXT,TEXT,TEXT,TEXT)

TO veltora_app;

GRANT USAGE ON SCHEMA community
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION

community.admin_record_activity(UUID,UUID,TEXT,INTEGER,TEXT),
community.admin_activity_history(UUID)

TO veltora_admin_auth;

COMMIT;