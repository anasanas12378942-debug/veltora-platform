BEGIN;

CREATE SCHEMA IF NOT EXISTS security;

REVOKE ALL ON SCHEMA security FROM PUBLIC;

CREATE TABLE security.sessions (
    sid VARCHAR PRIMARY KEY,
    sess JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX idx_sessions_expire
ON security.sessions(expire);

GRANT USAGE ON SCHEMA security TO veltora_app;

GRANT SELECT, INSERT, UPDATE, DELETE
ON security.sessions TO veltora_app;

COMMIT;