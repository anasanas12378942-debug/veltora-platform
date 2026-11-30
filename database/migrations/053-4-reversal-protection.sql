BEGIN;

ALTER TABLE finance.journal_entries
ADD COLUMN reversal_of UUID
REFERENCES finance.journal_entries(id);

ALTER TABLE finance.journal_entries
ADD CONSTRAINT finance_reversal_reference_check
CHECK (
    (operation_type='reversal' AND reversal_of IS NOT NULL)
    OR
    (operation_type<>'reversal' AND reversal_of IS NULL)
);

ALTER TABLE finance.journal_entries
ADD CONSTRAINT finance_no_self_reversal
CHECK(reversal_of IS DISTINCT FROM id);

CREATE UNIQUE INDEX finance_single_reversal
ON finance.journal_entries(reversal_of)
WHERE reversal_of IS NOT NULL;

CREATE OR REPLACE FUNCTION finance.validate_reversal()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF NEW.status='posted'
       AND OLD.status='draft'
       AND NEW.operation_type='reversal' THEN

        PERFORM 1
        FROM finance.journal_entries
        WHERE id=NEW.reversal_of
          AND status='posted'
          AND operation_type<>'reversal'
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'INVALID ORIGINAL JOURNAL';
        END IF;

        IF EXISTS(

            SELECT 1
            FROM (

                (
                    SELECT
                        account_id,
                        debit_cents,
                        credit_cents
                    FROM finance.journal_lines
                    WHERE journal_id=NEW.id

                    EXCEPT ALL

                    SELECT
                        account_id,
                        credit_cents,
                        debit_cents
                    FROM finance.journal_lines
                    WHERE journal_id=NEW.reversal_of
                )

                UNION ALL

                (
                    SELECT
                        account_id,
                        credit_cents,
                        debit_cents
                    FROM finance.journal_lines
                    WHERE journal_id=NEW.reversal_of

                    EXCEPT ALL

                    SELECT
                        account_id,
                        debit_cents,
                        credit_cents
                    FROM finance.journal_lines
                    WHERE journal_id=NEW.id
                )

            ) differences

        ) THEN

            RAISE EXCEPTION 'REVERSAL DOES NOT MATCH ORIGINAL';

        END IF;

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_validate_reversal
BEFORE UPDATE
ON finance.journal_entries
FOR EACH ROW
EXECUTE FUNCTION finance.validate_reversal();

REVOKE ALL ON FUNCTION
finance.validate_reversal()
FROM PUBLIC,veltora_app,veltora_admin_auth;

COMMIT;