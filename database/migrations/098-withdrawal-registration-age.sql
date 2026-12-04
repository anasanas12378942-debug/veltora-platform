BEGIN;
DO $$
BEGIN
    IF current_database() <> 'veltora' OR NOT EXISTS (
        SELECT 1 FROM finance.system_settings WHERE id=1 AND real_payments_enabled=false
    ) THEN RAISE EXCEPTION 'LOCAL TEST MODE REQUIRED'; END IF;
END;
$$;
CREATE FUNCTION finance.withdrawal_available_at(p_registered timestamptz)
RETURNS timestamptz LANGUAGE sql IMMUTABLE STRICT
SET search_path TO pg_catalog,pg_temp
AS $$ SELECT p_registered + interval '600 hours' $$;
REVOKE ALL ON FUNCTION finance.withdrawal_available_at(timestamptz) FROM PUBLIC;
CREATE FUNCTION finance.enforce_withdrawal_registration_age()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog,pg_temp AS $$
DECLARE v_available_at timestamptz;
BEGIN
    IF NEW.request_type <> 'withdrawal' THEN RETURN NEW; END IF;
    IF NOT EXISTS (SELECT 1 FROM finance.system_settings WHERE id=1 AND real_payments_enabled=false) THEN
        RAISE EXCEPTION 'TEST MODE REQUIRED';
    END IF;
    SELECT finance.withdrawal_available_at(u.created_at) INTO STRICT v_available_at
      FROM identity.users u WHERE u.id=NEW.user_id AND u.role='member';
    IF clock_timestamp() < v_available_at THEN
        RAISE EXCEPTION 'WITHDRAWAL REGISTRATION PERIOD NOT COMPLETED' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION finance.enforce_withdrawal_registration_age() FROM PUBLIC;
CREATE TRIGGER withdrawal_registration_age
BEFORE INSERT ON finance.payment_requests
FOR EACH ROW EXECUTE FUNCTION finance.enforce_withdrawal_registration_age();
DO $$
DECLARE def text; marker text := 'RETURN finance.current_policy();';
BEGIN
    def := pg_get_functiondef('finance.member_financial_policy(uuid)'::regprocedure);
    IF (length(def)-length(replace(def,marker,'')))/length(marker)<>1 THEN
        RAISE EXCEPTION 'UNEXPECTED FINANCIAL POLICY FUNCTION';
    END IF;
    EXECUTE replace(def,marker,$replacement$RETURN finance.current_policy() || (
        SELECT jsonb_build_object(
            'withdrawalAgeDays',25,
            'withdrawalAvailableAt',finance.withdrawal_available_at(u.created_at),
            'withdrawalAgeEligible',clock_timestamp() >= finance.withdrawal_available_at(u.created_at)
        ) FROM identity.users u WHERE u.id=p_user
    );$replacement$);
    IF finance.withdrawal_available_at('2026-12-01 10:00:00+03'::timestamptz)
         IS DISTINCT FROM '2026-12-26 10:00:00+03'::timestamptz THEN
        RAISE EXCEPTION 'DATE CALCULATION FAILED';
    END IF;
    RAISE NOTICE 'PASS: 25-day (600-hour) calculation';
END;
$$;
-- Test the actual trigger against existing members without creating payment requests.
CREATE TEMP TABLE age_test_probe (request_type text,user_id uuid) ON COMMIT DROP;
CREATE TRIGGER probe_age BEFORE INSERT ON age_test_probe FOR EACH ROW EXECUTE FUNCTION finance.enforce_withdrawal_registration_age();
DO $$
DECLARE young uuid; mature uuid;
BEGIN
    SELECT id INTO young FROM identity.users WHERE role='member' AND clock_timestamp()<finance.withdrawal_available_at(created_at) LIMIT 1;
    SELECT id INTO mature FROM identity.users WHERE role='member' AND clock_timestamp()>=finance.withdrawal_available_at(created_at) LIMIT 1;
    IF young IS NOT NULL THEN
        BEGIN
            INSERT INTO pg_temp.age_test_probe VALUES('withdrawal',young);
            RAISE EXCEPTION 'AGE GATE FAILED';
        EXCEPTION WHEN check_violation THEN
            IF SQLERRM <> 'WITHDRAWAL REGISTRATION PERIOD NOT COMPLETED' THEN RAISE; END IF;
        END;
        INSERT INTO pg_temp.age_test_probe VALUES('deposit',young);
        RAISE NOTICE 'PASS: young withdrawal blocked, deposit unchanged';
    ELSE RAISE NOTICE 'SKIP: no young member fixture'; END IF;
    IF mature IS NOT NULL THEN
        INSERT INTO pg_temp.age_test_probe VALUES('withdrawal',mature);
        RAISE NOTICE 'PASS: mature member passes age gate';
    ELSE RAISE NOTICE 'SKIP: no mature member fixture'; END IF;
END;
$$;
COMMIT;
