BEGIN;

LOCK TABLE finance.journal_entries IN ACCESS EXCLUSIVE MODE;
LOCK TABLE finance.journal_lines IN ACCESS EXCLUSIVE MODE;
LOCK TABLE finance.accounts IN ACCESS EXCLUSIVE MODE;

-- 1. Account concurrency protection

ALTER TABLE finance.accounts
ADD COLUMN posting_version BIGINT NOT NULL DEFAULT 0
CHECK(posting_version>=0);

CREATE OR REPLACE FUNCTION finance.protect_account()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'ACCOUNT DELETION FORBIDDEN';
    END IF;

    IF (to_jsonb(NEW)-'posting_version')
       IS DISTINCT FROM
       (to_jsonb(OLD)-'posting_version') THEN

        RAISE EXCEPTION 'ACCOUNT DETAILS ARE IMMUTABLE';

    END IF;

    IF NEW.posting_version<>OLD.posting_version+1 THEN
        RAISE EXCEPTION 'INVALID POSTING VERSION';
    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_protect_account
BEFORE UPDATE OR DELETE
ON finance.accounts
FOR EACH ROW
EXECUTE FUNCTION finance.protect_account();

-- 2. Harden journal posting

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

    IF (to_jsonb(NEW)-'status'-'posted_at')
       IS DISTINCT FROM
       (to_jsonb(OLD)-'status'-'posted_at') THEN

        RAISE EXCEPTION 'JOURNAL DETAILS CANNOT CHANGE';

    END IF;

    SELECT
        COALESCE(SUM(debit_cents),0),
        COALESCE(SUM(credit_cents),0),
        COUNT(*)

    INTO v_debits,v_credits,v_count

    FROM finance.journal_lines
    WHERE journal_id=OLD.id;

    IF v_count<2
       OR v_debits<>v_credits
       OR v_debits<=0 THEN

        RAISE EXCEPTION 'UNBALANCED JOURNAL';

    END IF;

    FOR v_account IN

        SELECT DISTINCT account_id
        FROM finance.journal_lines
        WHERE journal_id=OLD.id
        ORDER BY account_id

    LOOP

        UPDATE finance.accounts
        SET posting_version=posting_version+1
        WHERE id=v_account;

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

        JOIN finance.accounts a
          ON a.id=l.account_id

        WHERE l.journal_id=OLD.id
          AND l.account_id=v_account;

        IF v_balance<0 THEN
            RAISE EXCEPTION 'INSUFFICIENT BALANCE';
        END IF;

        IF v_balance>9223372036854775807 THEN
            RAISE EXCEPTION 'BALANCE LIMIT EXCEEDED';
        END IF;

    END LOOP;

    NEW.posted_at:=clock_timestamp();

    RETURN NEW;

END;
$$;

-- 3. Accounting integrity report

CREATE OR REPLACE FUNCTION finance.integrity_report()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$

    SELECT jsonb_build_object(

        'accounts',(
            SELECT COUNT(*)
            FROM finance.accounts
        ),

        'postedJournals',(
            SELECT COUNT(*)
            FROM finance.journal_entries
            WHERE status='posted'
        ),

        'draftJournals',(
            SELECT COUNT(*)
            FROM finance.journal_entries
            WHERE status='draft'
        ),

        'unbalancedJournals',(

            SELECT COUNT(*)

            FROM (

                SELECT j.id

                FROM finance.journal_entries j

                LEFT JOIN finance.journal_lines l
                  ON l.journal_id=j.id

                WHERE j.status='posted'

                GROUP BY j.id

                HAVING COUNT(l.id)<2

                OR COALESCE(SUM(l.debit_cents),0)
                   <>COALESCE(SUM(l.credit_cents),0)

                OR COALESCE(SUM(l.debit_cents),0)<=0

            ) invalid

        ),

        'negativeAccounts',(

            SELECT COUNT(*)

            FROM finance.accounts a

            WHERE a.account_type IN (
                'cash',
                'member_available',
                'member_reserved'
            )

            AND finance.account_balance(a.id)<0

        ),

        'trialBalanceCents',(

            SELECT COALESCE(
                SUM(l.debit_cents-l.credit_cents),0
            )::TEXT

            FROM finance.journal_lines l

            JOIN finance.journal_entries j
              ON j.id=l.journal_id

            WHERE j.status='posted'

        ),

        'membersMissingAccounts',(

            SELECT COUNT(*)

            FROM identity.users u

            WHERE u.role='member'

            AND (

                SELECT COUNT(*)

                FROM finance.accounts a

                WHERE a.user_id=u.id

                AND a.account_type IN (
                    'member_available',
                    'member_reserved'
                )

            )<>2

        ),

        'realPaymentsEnabled',(

            SELECT real_payments_enabled
            FROM finance.system_settings
            WHERE id=1

        )

    );

$$;

REVOKE ALL ON FUNCTION
finance.protect_account()
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.integrity_report()
FROM PUBLIC,veltora_app,veltora_admin_auth;

-- 4. Verify existing accounting integrity

DO $$
DECLARE
    r JSONB;
BEGIN

    r:=finance.integrity_report();

    IF (r->>'unbalancedJournals')::BIGINT<>0
       OR (r->>'negativeAccounts')::BIGINT<>0
       OR (r->>'trialBalanceCents')::NUMERIC<>0
       OR (r->>'membersMissingAccounts')::BIGINT<>0
       OR (r->>'realPaymentsEnabled')::BOOLEAN
          IS DISTINCT FROM FALSE THEN

        RAISE EXCEPTION 'FINANCIAL INTEGRITY FAILED: %',r;

    END IF;

    RAISE NOTICE 'FINANCIAL INTEGRITY PASSED: %',r;

END;
$$;

COMMIT;

SELECT jsonb_pretty(finance.integrity_report());