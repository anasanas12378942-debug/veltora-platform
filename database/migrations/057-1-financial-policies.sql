BEGIN;

CREATE TABLE finance.policy_versions (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    version INTEGER NOT NULL UNIQUE
        CHECK(version>0),

    currency CHAR(3) NOT NULL DEFAULT 'USD'
        CHECK(currency='USD'),

    membership_amount_cents BIGINT NOT NULL
        CHECK(membership_amount_cents>0),

    membership_fee_bps INTEGER NOT NULL
        CHECK(membership_fee_bps BETWEEN 0 AND 10000),

    withdrawal_fee_bps INTEGER NOT NULL
        CHECK(withdrawal_fee_bps BETWEEN 0 AND 10000),

    distribution_weekday SMALLINT NOT NULL DEFAULT 5
        CHECK(distribution_weekday=5),

    distribution_timezone TEXT NOT NULL DEFAULT 'Asia/Damascus'
        CHECK(distribution_timezone='Asia/Damascus'),

    distribution_basis TEXT NOT NULL DEFAULT 'verified_contracts'
        CHECK(distribution_basis='verified_contracts'),

    referral_financial_effect BOOLEAN NOT NULL DEFAULT false
        CHECK(referral_financial_effect=false),

    power_financial_effect BOOLEAN NOT NULL DEFAULT false
        CHECK(power_financial_effect=false),

    real_payments_enabled BOOLEAN NOT NULL DEFAULT false
        CHECK(real_payments_enabled=false),

    created_by UUID REFERENCES identity.users(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now()

);

INSERT INTO finance.policy_versions(

    version,
    membership_amount_cents,
    membership_fee_bps,
    withdrawal_fee_bps

)
VALUES(

    1,
    50000,
    1000,
    1000

);

CREATE TABLE finance.active_policy (

    id SMALLINT PRIMARY KEY CHECK(id=1),

    policy_id UUID NOT NULL
        REFERENCES finance.policy_versions(id),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()

);

INSERT INTO finance.active_policy(id,policy_id)

SELECT 1,id

FROM finance.policy_versions

WHERE version=1;

CREATE OR REPLACE FUNCTION finance.protect_policy_version()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    RAISE EXCEPTION 'FINANCIAL POLICY VERSION IS IMMUTABLE';

END;
$$;

CREATE TRIGGER finance_policy_version_protection

BEFORE UPDATE OR DELETE
ON finance.policy_versions

FOR EACH ROW

EXECUTE FUNCTION finance.protect_policy_version();

CREATE OR REPLACE FUNCTION finance.current_policy()
RETURNS JSONB
LANGUAGE sql
SET search_path=pg_catalog,pg_temp
AS $$

    SELECT jsonb_build_object(

        'version',p.version,

        'currency',p.currency,

        'membershipAmountCents',
        p.membership_amount_cents::TEXT,

        'membershipFeeBps',
        p.membership_fee_bps,

        'membershipFeeCents',
        (
            p.membership_amount_cents::NUMERIC
            *p.membership_fee_bps/10000
        )::BIGINT::TEXT,

        'membershipNetCents',
        (
            p.membership_amount_cents
            -
            (
                p.membership_amount_cents::NUMERIC
                *p.membership_fee_bps/10000
            )::BIGINT
        )::TEXT,

        'withdrawalFeeBps',
        p.withdrawal_fee_bps,

        'distributionWeekday',
        p.distribution_weekday,

        'distributionTimezone',
        p.distribution_timezone,

        'distributionBasis',
        p.distribution_basis,

        'referralFinancialEffect',
        p.referral_financial_effect,

        'powerFinancialEffect',
        p.power_financial_effect,

        'realPaymentsEnabled',
        false

    )

    FROM finance.active_policy a

    JOIN finance.policy_versions p
      ON p.id=a.policy_id

    WHERE a.id=1;

$$;

CREATE OR REPLACE FUNCTION finance.member_financial_policy(

    p_user UUID

)
RETURNS JSONB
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
          AND status IN (
              'pending',
              'approved',
              'active'
          )

    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    RETURN finance.current_policy();

END;
$$;

CREATE OR REPLACE FUNCTION finance.admin_financial_policy(

    p_admin UUID

)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    PERFORM projects.require_super_admin(p_admin);

    RETURN finance.current_policy();

END;
$$;

REVOKE ALL ON TABLE

finance.policy_versions,
finance.active_policy

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.protect_policy_version(),
finance.current_policy()

FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.member_financial_policy(UUID)

FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION

finance.admin_financial_policy(UUID)

FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION

finance.member_financial_policy(UUID)

TO veltora_app;

GRANT EXECUTE ON FUNCTION

finance.admin_financial_policy(UUID)

TO veltora_admin_auth;

DO $$
DECLARE
    v_policy JSONB;
BEGIN

    v_policy:=finance.current_policy();

    IF v_policy IS NULL THEN

        RAISE EXCEPTION 'FINANCIAL POLICY MISSING';

    END IF;

    IF v_policy->>'membershipAmountCents'
       IS DISTINCT FROM '50000' THEN

        RAISE EXCEPTION 'INVALID MEMBERSHIP AMOUNT';

    END IF;

    IF v_policy->>'membershipFeeCents'
       IS DISTINCT FROM '5000' THEN

        RAISE EXCEPTION 'INVALID MEMBERSHIP FEE';

    END IF;

    IF v_policy->>'membershipNetCents'
       IS DISTINCT FROM '45000' THEN

        RAISE EXCEPTION 'INVALID MEMBERSHIP NET';

    END IF;

    IF v_policy->>'realPaymentsEnabled'
       IS DISTINCT FROM 'false' THEN

        RAISE EXCEPTION 'REAL PAYMENTS MUST REMAIN DISABLED';

    END IF;

    IF v_policy->>'referralFinancialEffect'
       IS DISTINCT FROM 'false'
       OR v_policy->>'powerFinancialEffect'
       IS DISTINCT FROM 'false' THEN

        RAISE EXCEPTION 'INVALID DISTRIBUTION POLICY';

    END IF;

END;
$$;

COMMIT;

SELECT jsonb_pretty(finance.current_policy());