BEGIN;

CREATE TABLE finance.weekly_task_distributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    distribution_date DATE NOT NULL UNIQUE
        CHECK(EXTRACT(ISODOW FROM distribution_date)=5),

    point_value_cents BIGINT NOT NULL
        CHECK(point_value_cents>=0),

    total_points BIGINT NOT NULL
        CHECK(total_points>=0),

    total_amount_cents BIGINT NOT NULL
        CHECK(total_amount_cents>=0),

    approved_by UUID NOT NULL
        REFERENCES identity.users(id),

    journal_id UUID UNIQUE
        REFERENCES finance.journal_entries(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK(
        total_amount_cents =
        total_points::NUMERIC * point_value_cents
    )
);

CREATE TABLE finance.weekly_task_distribution_members (
    distribution_id UUID NOT NULL
        REFERENCES finance.weekly_task_distributions(id),

    user_id UUID NOT NULL
        REFERENCES identity.users(id),

    points BIGINT NOT NULL CHECK(points>0),

    amount_cents BIGINT NOT NULL CHECK(amount_cents>=0),

    PRIMARY KEY(distribution_id,user_id)
);

REVOKE ALL ON
    finance.weekly_task_distributions,
    finance.weekly_task_distribution_members
FROM PUBLIC,veltora_app,veltora_admin_auth;

COMMIT;