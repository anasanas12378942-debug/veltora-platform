BEGIN;

CREATE OR REPLACE FUNCTION tasks.member_daily_status(
    p_user UUID
)
RETURNS TABLE(
    slot_id SMALLINT,
    start_time TIME,
    duration_minutes INTEGER,
    completed BOOLEAN,
    available BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_now TIMESTAMP;
BEGIN

    IF NOT EXISTS (
        SELECT 1 FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status='active'
    ) THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';
    END IF;

    v_now := clock_timestamp() AT TIME ZONE 'Asia/Damascus';

    RETURN QUERY
    SELECT
        s.id::SMALLINT,
        s.start_time::TIME,
        s.duration_minutes::INTEGER,
        EXISTS(
            SELECT 1
            FROM tasks.completions c
            WHERE c.user_id=p_user
              AND c.slot_id=s.id
              AND c.task_date=v_now::DATE
        ),
        (
            v_now >= v_now::DATE+s.start_time
            AND
            v_now < v_now::DATE+s.start_time+
                make_interval(mins=>s.duration_minutes)
        )
    FROM tasks.daily_slots s
    WHERE s.enabled=TRUE
    ORDER BY s.start_time;

END;
$$;

CREATE OR REPLACE FUNCTION tasks.complete_daily_task(
    p_user UUID,
    p_slot SMALLINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_now TIMESTAMP;
    v_start TIME;
    v_duration INTEGER;
BEGIN

    PERFORM 1 FROM identity.users
    WHERE id=p_user
      AND role='member'
      AND status='active'
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';
    END IF;

    SELECT s.start_time,s.duration_minutes
    INTO v_start,v_duration
    FROM tasks.daily_slots s
    WHERE s.id=p_slot
      AND s.enabled=TRUE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    v_now := clock_timestamp() AT TIME ZONE 'Asia/Damascus';

    IF v_now < v_now::DATE+v_start OR
       v_now >= v_now::DATE+v_start+
           make_interval(mins=>v_duration) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO tasks.completions(
        user_id,
        slot_id,
        task_date,
        demo_points
    )
    VALUES(
        p_user,
        p_slot,
        v_now::DATE,
        1
    )
    ON CONFLICT(user_id,slot_id,task_date)
    DO NOTHING;

    RETURN FOUND;

END;
$$;

REVOKE ALL ON FUNCTION
tasks.member_daily_status(UUID)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
tasks.complete_daily_task(UUID,SMALLINT)
FROM PUBLIC;

GRANT USAGE ON SCHEMA tasks TO veltora_app;

GRANT EXECUTE ON FUNCTION
tasks.member_daily_status(UUID)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
tasks.complete_daily_task(UUID,SMALLINT)
TO veltora_app;

COMMIT;