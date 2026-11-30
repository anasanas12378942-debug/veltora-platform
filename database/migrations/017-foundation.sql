BEGIN;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS membership;
CREATE SCHEMA IF NOT EXISTS tasks;
CREATE SCHEMA IF NOT EXISTS market;
CREATE SCHEMA IF NOT EXISTS projects;
CREATE SCHEMA IF NOT EXISTS finance;
CREATE SCHEMA IF NOT EXISTS communication;
CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE identity.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE,
    phone TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member'
        CHECK (role IN ('member','admin','super_admin')),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','active','suspended','closed')),
    language TEXT NOT NULL DEFAULT 'en'
        CHECK (language IN ('en','ar')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE identity.profiles (
    user_id UUID PRIMARY KEY REFERENCES identity.users(id),
    full_name TEXT,
    identity_document_key TEXT,
    identity_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (identity_status IN ('pending','approved','rejected')),
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES identity.users(id)
);

CREATE TABLE membership.plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    demo_price_cents BIGINT NOT NULL CHECK (demo_price_cents >= 0),
    enabled BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO membership.plans (name,demo_price_cents)
VALUES ('VELTORA Standard',50000);

CREATE TABLE membership.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    plan_id UUID NOT NULL REFERENCES membership.plans(id),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','cancelled','expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tasks.daily_slots (
    id SMALLINT PRIMARY KEY,
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    start_time TIME NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 60
        CHECK (duration_minutes BETWEEN 1 AND 120),
    enabled BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO tasks.daily_slots
(id,name_en,name_ar,start_time)
VALUES
(1,'Morning Task','المهمة الصباحية','09:00'),
(2,'Afternoon Task','مهمة بعد الظهر','15:00'),
(3,'Evening Task','المهمة المسائية','21:00');

CREATE TABLE tasks.completions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    slot_id SMALLINT NOT NULL REFERENCES tasks.daily_slots(id),
    task_date DATE NOT NULL,
    demo_points INTEGER NOT NULL DEFAULT 0
        CHECK (demo_points >= 0),
    completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id,slot_id,task_date)
);

CREATE TABLE market.assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO market.assets (symbol,name)
VALUES
('XAUUSD','Gold'),
('XAGUSD','Silver'),
('BTCUSD','Bitcoin'),
('ETHUSD','Ethereum'),
('EURUSD','Euro / US Dollar'),
('GBPUSD','British Pound / US Dollar'),
('USOIL','Crude Oil');

CREATE TABLE market.signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id UUID NOT NULL REFERENCES market.assets(id),
    direction TEXT NOT NULL
        CHECK (direction IN ('BUY','SELL','NEUTRAL')),
    timeframe TEXT NOT NULL,
    reference_price NUMERIC(24,8)
        CHECK (reference_price > 0),
    confidence_score NUMERIC(5,2)
        CHECK (confidence_score BETWEEN 0 AND 100),
    explanation TEXT,
    indicators JSONB NOT NULL DEFAULT '{}',
    is_simulation BOOLEAN NOT NULL DEFAULT true
        CHECK (is_simulation = true),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK (expires_at > created_at)
);

CREATE TABLE projects.real_estate (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    description_en TEXT,
    description_ar TEXT,
    location TEXT,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','review','published','completed')),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (status <> 'published' OR verified_at IS NOT NULL)
);

CREATE TABLE finance.weekly_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','reviewed','cancelled')),
    demo_profit_cents BIGINT NOT NULL DEFAULT 0,
    document_reference TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_by UUID REFERENCES identity.users(id),
    CHECK (period_end >= period_start),
    CHECK (EXTRACT(ISODOW FROM period_end) = 5),
    UNIQUE(period_start,period_end)
);

CREATE TABLE communication.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE communication.support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES identity.users(id),
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open','pending','closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE communication.support_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES communication.support_tickets(id),
    sender_id UUID NOT NULL REFERENCES identity.users(id),
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit.events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES identity.users(id),
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tasks_user_date
ON tasks.completions(user_id,task_date);

CREATE INDEX idx_market_signals_asset
ON market.signals(asset_id,created_at DESC);

CREATE INDEX idx_notifications_user
ON communication.notifications(user_id,created_at DESC);

CREATE INDEX idx_audit_actor
ON audit.events(actor_id,created_at DESC);

REVOKE ALL ON DATABASE veltora FROM PUBLIC;

REVOKE ALL ON SCHEMA
identity,membership,tasks,market,projects,
finance,communication,audit
FROM PUBLIC;

COMMIT;
