BEGIN;

ALTER TABLE projects.real_estate
ADD COLUMN project_code TEXT UNIQUE;

ALTER TABLE projects.real_estate
ADD COLUMN acquisition_cost_cents BIGINT NOT NULL DEFAULT 0
CHECK(acquisition_cost_cents>=0);

ALTER TABLE projects.real_estate
ADD COLUMN construction_cost_cents BIGINT NOT NULL DEFAULT 0
CHECK(construction_cost_cents>=0);

ALTER TABLE projects.real_estate
ADD COLUMN verification_reference TEXT;

ALTER TABLE projects.real_estate
ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE projects.financial_records (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    project_id UUID NOT NULL
        REFERENCES projects.real_estate(id),

    operation_key UUID NOT NULL UNIQUE,

    record_type TEXT NOT NULL CHECK(
        record_type IN ('revenue','expense')
    ),

    amount_cents BIGINT NOT NULL
        CHECK(amount_cents>0),

    description TEXT NOT NULL
        CHECK(char_length(description) BETWEEN 3 AND 1000),

    document_reference TEXT NOT NULL UNIQUE
        CHECK(char_length(document_reference) BETWEEN 3 AND 500),

    realized_date DATE NOT NULL,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','verified','rejected')),

    created_by UUID NOT NULL
        REFERENCES identity.users(id),

    reviewed_by UUID
        REFERENCES identity.users(id),

    reviewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(
        (status='pending' AND reviewed_by IS NULL
         AND reviewed_at IS NULL)
        OR
        (status IN ('verified','rejected')
         AND reviewed_by IS NOT NULL
         AND reviewed_at IS NOT NULL)
    )
);

CREATE INDEX projects_financial_records_idx
ON projects.financial_records(project_id,realized_date);

CREATE TABLE finance.weekly_profit_reports (

    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    period_start DATE NOT NULL,

    period_end DATE NOT NULL UNIQUE,

    revenue_cents BIGINT NOT NULL
        CHECK(revenue_cents>=0),

    expense_cents BIGINT NOT NULL
        CHECK(expense_cents>=0),

    realized_profit_cents BIGINT GENERATED ALWAYS AS
        (revenue_cents-expense_cents) STORED,

    proposed_distribution_cents BIGINT NOT NULL DEFAULT 0
        CHECK(proposed_distribution_cents>=0),

    status TEXT NOT NULL DEFAULT 'draft'
        CHECK(status IN ('draft','reviewed','cancelled')),

    document_reference TEXT NOT NULL,

    created_by UUID NOT NULL
        REFERENCES identity.users(id),

    reviewed_by UUID
        REFERENCES identity.users(id),

    reviewed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(period_end=period_start+6),

    CHECK(EXTRACT(ISODOW FROM period_end)=5),

    CHECK(
        proposed_distribution_cents
        <=GREATEST(revenue_cents-expense_cents,0)
    ),

    CHECK(
        (status='reviewed' AND reviewed_by IS NOT NULL
         AND reviewed_at IS NOT NULL)
        OR
        (status<>'reviewed' AND reviewed_by IS NULL
         AND reviewed_at IS NULL)
    )
);

CREATE OR REPLACE FUNCTION projects.protect_financial_record()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'FINANCIAL RECORD DELETION FORBIDDEN';
    END IF;

    IF TG_OP='INSERT' THEN

        IF NEW.status<>'pending' THEN
            RAISE EXCEPTION 'INVALID INITIAL STATUS';
        END IF;

        RETURN NEW;

    END IF;

    IF OLD.status<>'pending'
       OR NEW.status NOT IN ('verified','rejected') THEN

        RAISE EXCEPTION 'INVALID REVIEW TRANSITION';

    END IF;

    IF (
        to_jsonb(NEW)-'status'-'reviewed_by'-'reviewed_at'
    ) IS DISTINCT FROM (
        to_jsonb(OLD)-'status'-'reviewed_by'-'reviewed_at'
    ) THEN

        RAISE EXCEPTION 'FINANCIAL RECORD IS IMMUTABLE';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER projects_protect_financial_record
BEFORE INSERT OR UPDATE OR DELETE
ON projects.financial_records
FOR EACH ROW
EXECUTE FUNCTION projects.protect_financial_record();

CREATE OR REPLACE FUNCTION finance.protect_weekly_profit_report()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN

    IF TG_OP='DELETE' THEN
        RAISE EXCEPTION 'REPORT DELETION FORBIDDEN';
    END IF;

    IF TG_OP='INSERT' THEN

        IF NEW.status<>'draft' THEN
            RAISE EXCEPTION 'REPORT MUST START AS DRAFT';
        END IF;

        RETURN NEW;

    END IF;

    IF OLD.status<>'draft' THEN
        RAISE EXCEPTION 'FINAL REPORT IS IMMUTABLE';
    END IF;

    IF NEW.status NOT IN ('reviewed','cancelled') THEN
        RAISE EXCEPTION 'INVALID REPORT TRANSITION';
    END IF;

    IF (
        to_jsonb(NEW)-'status'-'reviewed_by'
        -'reviewed_at'-'realized_profit_cents'
    ) IS DISTINCT FROM (
        to_jsonb(OLD)-'status'-'reviewed_by'
        -'reviewed_at'-'realized_profit_cents'
    ) THEN

        RAISE EXCEPTION 'REPORT DETAILS ARE IMMUTABLE';

    END IF;

    RETURN NEW;

END;
$$;

CREATE TRIGGER finance_protect_weekly_profit_report
BEFORE INSERT OR UPDATE OR DELETE
ON finance.weekly_profit_reports
FOR EACH ROW
EXECUTE FUNCTION finance.protect_weekly_profit_report();

CREATE OR REPLACE FUNCTION projects.member_published_projects(
    p_user UUID
)
RETURNS TABLE(
    project_id UUID,
    project_code TEXT,
    name_en TEXT,
    name_ar TEXT,
    description_en TEXT,
    description_ar TEXT,
    location TEXT,
    verified_at TIMESTAMPTZ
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

    RETURN QUERY

    SELECT
        p.id,
        p.project_code,
        p.name_en,
        p.name_ar,
        p.description_en,
        p.description_ar,
        p.location,
        p.verified_at

    FROM projects.real_estate p

    WHERE p.status='published'
      AND p.verified_at IS NOT NULL
      AND p.verification_reference IS NOT NULL

    ORDER BY p.created_at DESC

    LIMIT 100;

END;
$$;

CREATE OR REPLACE FUNCTION finance.member_weekly_profit_reports(
    p_user UUID
)
RETURNS TABLE(
    period_start DATE,
    period_end DATE,
    realized_profit_cents BIGINT,
    proposed_distribution_cents BIGINT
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

    RETURN QUERY

    SELECT
        r.period_start,
        r.period_end,
        r.realized_profit_cents,
        r.proposed_distribution_cents

    FROM finance.weekly_profit_reports r
    WHERE r.status='reviewed'

    ORDER BY r.period_end DESC
    LIMIT 52;

END;
$$;

REVOKE ALL ON TABLE projects.financial_records
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON TABLE finance.weekly_profit_reports
FROM PUBLIC,veltora_app,veltora_admin_auth;

REVOKE ALL ON FUNCTION
projects.protect_financial_record()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
finance.protect_weekly_profit_report()
FROM PUBLIC;

REVOKE ALL ON FUNCTION
projects.member_published_projects(UUID)
FROM PUBLIC,veltora_admin_auth;

REVOKE ALL ON FUNCTION
finance.member_weekly_profit_reports(UUID)
FROM PUBLIC,veltora_admin_auth;

GRANT USAGE ON SCHEMA projects TO veltora_app;

GRANT EXECUTE ON FUNCTION
projects.member_published_projects(UUID)
TO veltora_app;

GRANT EXECUTE ON FUNCTION
finance.member_weekly_profit_reports(UUID)
TO veltora_app;

COMMIT;