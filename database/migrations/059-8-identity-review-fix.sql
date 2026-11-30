BEGIN;

DO $$
DECLARE
    v_type TEXT;
    v_definition TEXT;
BEGIN
    SELECT data_type INTO STRICT v_type
    FROM information_schema.columns
    WHERE table_schema = 'identity'
      AND table_name = 'profiles'
      AND column_name = 'identity_document_key';

    RAISE NOTICE 'Document key type: %', v_type;

    IF v_type IN ('text','character varying') THEN

        SELECT pg_get_functiondef(
            'identity.admin_review_identity(uuid,uuid,uuid,text)'::regprocedure
        ) INTO v_definition;

        IF strpos(
            v_definition,
            'identity_document_key = p_document::text'
        ) > 0 THEN
            RAISE NOTICE 'Already corrected';

        ELSIF strpos(
            v_definition,
            'identity_document_key = p_document'
        ) > 0 THEN

            v_definition := replace(
                v_definition,
                'identity_document_key = p_document',
                'identity_document_key = p_document::text'
            );

            EXECUTE v_definition;

            RAISE NOTICE 'Identity comparison corrected';

        ELSE
            RAISE EXCEPTION 'Expected comparison not found';
        END IF;

    ELSIF v_type = 'uuid' THEN
        RAISE NOTICE 'UUID comparison already compatible';
    ELSE
        RAISE EXCEPTION 'Unexpected document key type: %', v_type;
    END IF;
END;
$$;

COMMIT;