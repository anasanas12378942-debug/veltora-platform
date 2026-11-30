BEGIN;

CREATE SCHEMA IF NOT EXISTS community;

REVOKE ALL ON SCHEMA community FROM PUBLIC;

CREATE TABLE community.invitation_codes (

    user_id UUID PRIMARY KEY
        REFERENCES identity.users(id),

    code TEXT NOT NULL UNIQUE
        DEFAULT upper(replace(gen_random_uuid()::text,'-','')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()

);

CREATE TABLE community.team_members (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    inviter_id UUID NOT NULL
        REFERENCES identity.users(id),

    member_id UUID NOT NULL UNIQUE
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(inviter_id<>member_id)

);

CREATE INDEX community_team_inviter_idx
ON community.team_members(inviter_id);

CREATE TABLE community.activity_records (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    activity_type TEXT NOT NULL
        CHECK(activity_type IN (
            'daily_activity',
            'participation',
            'consistency',
            'verified_service'
        )),

    points INTEGER NOT NULL
        CHECK(points BETWEEN 1 AND 100),

    reference TEXT NOT NULL UNIQUE,

    verified_by UUID NOT NULL
        REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()

);

CREATE INDEX community_activity_user_idx
ON community.activity_records(user_id,created_at);

CREATE TABLE community.power_settings (

    id SMALLINT PRIMARY KEY CHECK(id=1),

    base_power INTEGER NOT NULL DEFAULT 4
        CHECK(base_power=4),

    initial_member_points INTEGER NOT NULL DEFAULT 7
        CHECK(initial_member_points=7),

    additional_member_points INTEGER NOT NULL DEFAULT 10
        CHECK(additional_member_points=10),

    initial_member_limit INTEGER NOT NULL DEFAULT 5
        CHECK(initial_member_limit=5),

    maximum_power INTEGER NOT NULL DEFAULT 100
        CHECK(maximum_power=100)

);

INSERT INTO community.power_settings(id)
VALUES(1);

INSERT INTO community.invitation_codes(user_id)

SELECT id
FROM identity.users
WHERE role='member'

ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION community.create_invitation_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.role='member' THEN

        INSERT INTO community.invitation_codes(user_id)
        VALUES(NEW.id)
        ON CONFLICT DO NOTHING;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER community_create_invitation_code
AFTER INSERT ON identity.users
FOR EACH ROW
EXECUTE FUNCTION community.create_invitation_code();

CREATE OR REPLACE FUNCTION community.protect_team_members()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP<>'INSERT' THEN
        RAISE EXCEPTION 'TEAM RECORD IS IMMUTABLE';
    END IF;

    PERFORM pg_advisory_xact_lock(55001);

    IF NOT EXISTS(

        SELECT 1
        FROM identity.users
        WHERE id=NEW.inviter_id
          AND role='member'
          AND status='active'

    ) THEN

        RAISE EXCEPTION 'INVALID INVITER';

    END IF;

    IF NOT EXISTS(

        SELECT 1
        FROM identity.users
        WHERE id=NEW.member_id
          AND role='member'
          AND status='pending'

    ) THEN

        RAISE EXCEPTION 'INVALID NEW MEMBER';

    END IF;

    IF EXISTS(

        WITH RECURSIVE ancestors(id) AS (

            SELECT NEW.inviter_id

            UNION

            SELECT t.inviter_id
            FROM community.team_members t
            JOIN ancestors a
              ON t.member_id=a.id

        )

        SELECT 1
        FROM ancestors
        WHERE id=NEW.member_id

    ) THEN

        RAISE EXCEPTION 'CIRCULAR TEAM RELATION';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER community_protect_team_members
BEFORE INSERT OR UPDATE OR DELETE
ON community.team_members
FOR EACH ROW
EXECUTE FUNCTION community.protect_team_members();

CREATE OR REPLACE FUNCTION community.protect_activity_records()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP<>'INSERT' THEN
        RAISE EXCEPTION 'ACTIVITY RECORD IS IMMUTABLE';
    END IF;

    IF NOT EXISTS(

        SELECT 1
        FROM identity.users
        WHERE id=NEW.user_id
          AND role='member'
          AND status='active'

    ) THEN

        RAISE EXCEPTION 'INVALID MEMBER';

    END IF;

    IF NOT EXISTS(

        SELECT 1
        FROM identity.users
        WHERE id=NEW.verified_by
          AND role='super_admin'
          AND status='active'

    ) THEN

        RAISE EXCEPTION 'INVALID REVIEWER';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER community_protect_activity_records
BEFORE INSERT OR UPDATE OR DELETE
ON community.activity_records
FOR EACH ROW
EXECUTE FUNCTION community.protect_activity_records();

CREATE OR REPLACE FUNCTION community.calculate_power(

    p_team_count BIGINT,
    p_activity_points BIGINT

)
RETURNS INTEGER
LANGUAGE SQL
IMMUTABLE
SET search_path=pg_catalog,pg_temp
AS $$

    SELECT LEAST(

        100::NUMERIC,

        4
        + LEAST(GREATEST(p_team_count,0),5)*7
        + LEAST(
            GREATEST(p_team_count-5,0),
            10
          )*10
        + LEAST(GREATEST(p_activity_points,0),100)

    )::INTEGER;

$$;

CREATE OR REPLACE FUNCTION community.member_power(
    p_user UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE

    v_team BIGINT;
    v_activity BIGINT;
    v_tasks BIGINT;
    v_service BIGINT;
    v_power INTEGER;
    v_level TEXT;
    v_code TEXT;

BEGIN

    IF NOT EXISTS(

        SELECT 1
        FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status='active'

    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    SELECT code INTO STRICT v_code
    FROM community.invitation_codes
    WHERE user_id=p_user;

    SELECT COUNT(*)
    INTO v_team

    FROM community.team_members t

    JOIN identity.users u
      ON u.id=t.member_id

    WHERE t.inviter_id=p_user
      AND u.status='active';

    SELECT COUNT(*)
    INTO v_tasks

    FROM tasks.completions

    WHERE user_id=p_user
      AND task_date BETWEEN

        (now() AT TIME ZONE 'Asia/Damascus')::DATE-6

        AND

        (now() AT TIME ZONE 'Asia/Damascus')::DATE;

    SELECT COALESCE(SUM(points),0)
    INTO v_activity

    FROM community.activity_records

    WHERE user_id=p_user
      AND activity_type IN (
          'participation',
          'consistency',
          'verified_service'
      )
      AND created_at>=now()-INTERVAL '7 days';

    SELECT COALESCE(SUM(points),0)
    INTO v_service

    FROM community.activity_records

    WHERE user_id=p_user
      AND activity_type='verified_service'
      AND created_at>=now()-INTERVAL '7 days';

    v_power:=community.calculate_power(
        v_team,
        LEAST(v_tasks,21)+LEAST(v_activity,100)
    );

    v_level:=CASE

        WHEN v_power=100 THEN 'DIAMOND'
        WHEN v_power>=80 THEN 'PLATINUM'
        WHEN v_power>=60 THEN 'GOLD'
        WHEN v_power>=40 THEN 'SILVER'
        WHEN v_power>=20 THEN 'BRONZE'
        ELSE 'STARTER'

    END;

    RETURN jsonb_build_object(

        'invitationCode',v_code,

        'teamMembers',v_team,

        'teamUnlimited',true,

        'basePower',4,

        'teamPoints',
            LEAST(v_team,5)*7
            +LEAST(GREATEST(v_team-5,0),10)*10,

        'taskPoints',LEAST(v_tasks,21),

        'activityPoints',LEAST(v_activity,100),

        'powerPercent',v_power,

        'maximumPower',100,

        'level',v_level,

        'verifiedServicePoints',v_service,

        'investmentProfitMultiplier',false,

        'financialSettlementEnabled',false

    );

END;
$$;

CREATE OR REPLACE FUNCTION community.member_team(

    p_user UUID,
    p_offset INTEGER DEFAULT 0

)
RETURNS TABLE(

    member_number BIGINT,
    joined_at TIMESTAMPTZ,
    member_status TEXT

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
          AND status='active'

    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    IF p_offset IS NULL
       OR p_offset<0
       OR p_offset>1000000 THEN

        RAISE EXCEPTION 'INVALID OFFSET';

    END IF;

    RETURN QUERY

    SELECT

        row_number() OVER(
            ORDER BY t.created_at,t.id
        ),

        t.created_at,
        u.status

    FROM community.team_members t

    JOIN identity.users u
      ON u.id=t.member_id

    WHERE t.inviter_id=p_user

    ORDER BY t.created_at,t.id

    LIMIT 100 OFFSET p_offset;

END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA community
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA community
FROM PUBLIC,veltora_app,veltora_admin_auth;

GRANT USAGE ON SCHEMA community
TO veltora_app;

GRANT EXECUTE ON FUNCTION

community.member_power(UUID),
community.member_team(UUID,INTEGER)

TO veltora_app;

COMMIT;