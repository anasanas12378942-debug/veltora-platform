BEGIN;

CREATE TABLE finance.accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID REFERENCES identity.users(id),

    account_type TEXT NOT NULL CHECK (
        account_type IN (
            'cash',
            'member_available',
            'member_reserved',
            'membership_revenue',
            'retained_earnings',
            'distribution_expense'
        )
    ),

    currency CHAR(3) NOT NULL DEFAULT 'USD'
        CHECK(currency='USD'),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK (
        (account_type IN (
            'member_available','member_reserved'
        ) AND user_id IS NOT NULL)
        OR
        (account_type NOT IN (
            'member_available','member_reserved'
        ) AND user_id IS NULL)
    )
);

CREATE UNIQUE INDEX finance_member_account_unique
ON finance.accounts(user_id,account_type,currency)
WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX finance_system_account_unique
ON finance.accounts(account_type,currency)
WHERE user_id IS NULL;

CREATE TABLE finance.journal_entries (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    operation_key UUID NOT NULL UNIQUE,

    operation_type TEXT NOT NULL CHECK (
        operation_type IN (
            'deposit',
            'withdrawal',
            'reserve',
            'release',
            'membership',
            'distribution',
            'reversal'
        )
    ),

    description TEXT NOT NULL,

    actor_id UUID REFERENCES identity.users(id),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK(status IN ('draft','posted')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    posted_at TIMESTAMPTZ,

    CHECK (
        (status='posted' AND posted_at IS NOT NULL)
        OR
        (status='draft' AND posted_at IS NULL)
    )
);

CREATE TABLE finance.journal_lines (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    journal_id UUID NOT NULL
        REFERENCES finance.journal_entries(id),

    account_id UUID NOT NULL
        REFERENCES finance.accounts(id),

    debit_cents BIGINT NOT NULL DEFAULT 0,

    credit_cents BIGINT NOT NULL DEFAULT 0,

    CHECK (
        (debit_cents>0 AND credit_cents=0)
        OR
        (credit_cents>0 AND debit_cents=0)
    )
);

CREATE INDEX finance_lines_account_idx
ON finance.journal_lines(account_id);

CREATE INDEX finance_lines_journal_idx
ON finance.journal_lines(journal_id);

CREATE TABLE finance.payment_requests (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    operation_key UUID NOT NULL UNIQUE,

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    request_type TEXT NOT NULL
        CHECK(request_type IN ('deposit','withdrawal')),

    amount_cents BIGINT NOT NULL
        CHECK(amount_cents BETWEEN 1 AND 100000000),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN (
            'pending','approved','rejected',
            'settled','cancelled'
        )),

    external_reference TEXT UNIQUE,

    reviewed_by UUID REFERENCES identity.users(id),

    reviewed_at TIMESTAMPTZ,

    journal_id UUID UNIQUE
        REFERENCES finance.journal_entries(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK (
        status<>'settled'
        OR journal_id IS NOT NULL
    )
);

CREATE INDEX finance_requests_user_idx
ON finance.payment_requests(user_id,created_at DESC);

CREATE INDEX finance_requests_status_idx
ON finance.payment_requests(status,created_at);

CREATE TABLE finance.system_settings (

    id SMALLINT PRIMARY KEY CHECK(id=1),

    real_payments_enabled BOOLEAN NOT NULL DEFAULT FALSE
        CHECK(real_payments_enabled=FALSE),

    currency CHAR(3) NOT NULL DEFAULT 'USD',

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO finance.system_settings(id)
VALUES(1);

INSERT INTO finance.accounts(account_type)
VALUES
    ('cash'),
    ('membership_revenue'),
    ('retained_earnings'),
    ('distribution_expense');

INSERT INTO finance.accounts(user_id,account_type)
SELECT u.id,t.account_type
FROM identity.users u
CROSS JOIN (
    VALUES
        ('member_available'),
        ('member_reserved')
) AS t(account_type)
WHERE u.role='member';

CREATE OR REPLACE FUNCTION finance.create_member_accounts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.role='member' THEN

        INSERT INTO finance.accounts(
            user_id,account_type
        )
        VALUES
            (NEW.id,'member_available'),
            (NEW.id,'member_reserved')
        ON CONFLICT DO NOTHING;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_member_accounts_trigger
AFTER INSERT ON identity.users
FOR EACH ROW
EXECUTE FUNCTION finance.create_member_accounts();

CREATE OR REPLACE FUNCTION finance.account_balance(
    p_account UUID
)
RETURNS BIGINT
LANGUAGE sql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
    SELECT COALESCE(
        SUM(
            CASE
                WHEN a.account_type IN (
                    'cash','distribution_expense'
                )
                THEN l.debit_cents-l.credit_cents
                ELSE l.credit_cents-l.debit_cents
            END
        ),0
    )::BIGINT
    FROM finance.accounts a
    JOIN finance.journal_lines l
      ON l.account_id=a.id
    JOIN finance.journal_entries j
      ON j.id=l.journal_id
    WHERE a.id=p_account
      AND j.status='posted';
$$;

CREATE OR REPLACE FUNCTION finance.protect_journal_lines()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_status TEXT;
BEGIN

    IF TG_OP<>'INSERT' THEN
        RAISE EXCEPTION 'JOURNAL LINES ARE IMMUTABLE';
    END IF;

    SELECT status INTO v_status
    FROM finance.journal_entries
    WHERE id=NEW.journal_id
    FOR UPDATE;

    IF v_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'JOURNAL IS NOT DRAFT';
    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_protect_lines
BEFORE INSERT OR UPDATE OR DELETE
ON finance.journal_lines
FOR EACH ROW
EXECUTE FUNCTION finance.protect_journal_lines();

CREATE OR REPLACE FUNCTION finance.protect_journal()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_debits NUMERIC;
    v_credits NUMERIC;
    v_count BIGINT;
    v_account UUID;
    v_balance NUMERIC;
BEGIN

    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'JOURNAL DELETION FORBIDDEN';
    END IF;

    IF TG_OP='INSERT' THEN

        IF NEW.status<>'draft' THEN
            RAISE EXCEPTION 'NEW JOURNAL MUST BE DRAFT';
        END IF;

        RETURN NEW;

    END IF;

    IF OLD.status='posted' THEN
        RAISE EXCEPTION 'POSTED JOURNAL IS IMMUTABLE';
    END IF;

    IF NEW.status<>'posted' THEN
        RAISE EXCEPTION 'INVALID JOURNAL TRANSITION';
    END IF;

    IF (
        to_jsonb(NEW)-'status'-'posted_at'
    ) IS DISTINCT FROM (
        to_jsonb(OLD)-'status'-'posted_at'
    ) THEN
        RAISE EXCEPTION 'JOURNAL DETAILS CANNOT CHANGE';
    END IF;

    SELECT
        COALESCE(SUM(debit_cents),0),
        COALESCE(SUM(credit_cents),0),
        COUNT(*)
    INTO v_debits,v_credits,v_count
    FROM finance.journal_lines
    WHERE journal_id=OLD.id;

    IF v_count<2 OR
       v_debits<>v_credits OR
       v_debits<=0 THEN

        RAISE EXCEPTION 'UNBALANCED JOURNAL';

    END IF;

    FOR v_account IN

        SELECT DISTINCT account_id
        FROM finance.journal_lines
        WHERE journal_id=OLD.id
        ORDER BY account_id

    LOOP

        PERFORM 1
        FROM finance.accounts
        WHERE id=v_account
        FOR UPDATE;

    END LOOP;

    FOR v_account IN

        SELECT DISTINCT a.id
        FROM finance.accounts a
        JOIN finance.journal_lines l
          ON l.account_id=a.id
        WHERE l.journal_id=OLD.id
          AND a.account_type IN (
              'cash',
              'member_available',
              'member_reserved'
          )

    LOOP

        SELECT finance.account_balance(v_account)
        + COALESCE(SUM(
            CASE
                WHEN a.account_type='cash'
                THEN l.debit_cents-l.credit_cents
                ELSE l.credit_cents-l.debit_cents
            END
        ),0)
        INTO v_balance
        FROM finance.journal_lines l
        JOIN finance.accounts a ON a.id=l.account_id
        WHERE l.journal_id=OLD.id
          AND l.account_id=v_account;

        IF v_balance<0 THEN
            RAISE EXCEPTION 'INSUFFICIENT BALANCE';
        END IF;

    END LOOP;

    NEW.posted_at:=clock_timestamp();

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_protect_journals
BEFORE INSERT OR UPDATE OR DELETE
ON finance.journal_entries
FOR EACH ROW
EXECUTE FUNCTION finance.protect_journal();

CREATE OR REPLACE FUNCTION finance.member_wallet(
    p_user UUID
)
RETURNS TABLE(
    available_cents BIGINT,
    reserved_cents BIGINT,
    total_cents BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
    v_available BIGINT;
    v_reserved BIGINT;
BEGIN

    IF NOT EXISTS(
        SELECT 1 FROM identity.users
        WHERE id=p_user
          AND role='member'
          AND status='active'
    ) THEN

        RAISE EXCEPTION 'ACCESS DENIED'
        USING ERRCODE='42501';

    END IF;

    SELECT COALESCE(
        SUM(finance.account_balance(id)),0
    )::BIGINT
    INTO v_available
    FROM finance.accounts
    WHERE user_id=p_user
      AND account_type='member_available';

    SELECT COALESCE(
        SUM(finance.account_balance(id)),0
    )::BIGINT
    INTO v_reserved
    FROM finance.accounts
    WHERE user_id=p_user
      AND account_type='member_reserved';

    RETURN QUERY SELECT
        v_available,
        v_reserved,
        v_available+v_reserved;

END;
$$;

REVOKE ALL ON ALL TABLES IN SCHEMA finance
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.create_member_accounts()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.account_balance(UUID)
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.protect_journal_lines()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.protect_journal()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.member_wallet(UUID)
FROM PUBLIC;

GRANT USAGE ON SCHEMA finance TO veltora_app;

GRANT EXECUTE ON FUNCTION
finance.member_wallet(UUID)
TO veltora_app;

COMMIT;