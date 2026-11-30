BEGIN;

CREATE ROLE veltora_admin_auth
    LOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOREPLICATION
    NOBYPASSRLS
    NOINHERIT;

ALTER ROLE veltora_admin_auth
SET search_path TO pg_catalog;

GRANT CONNECT ON DATABASE veltora
TO veltora_admin_auth;

GRANT USAGE ON SCHEMA identity
TO veltora_admin_auth;

REVOKE ALL ON FUNCTION
identity.get_admin_login_context(TEXT)
FROM PUBLIC,veltora_app;

REVOKE ALL ON FUNCTION
identity.get_admin_context(UUID)
FROM PUBLIC,veltora_app;

GRANT EXECUTE ON FUNCTION
identity.get_admin_login_context(TEXT)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.get_admin_context(UUID)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.get_admin_mfa_context(UUID)
TO veltora_admin_auth;

GRANT EXECUTE ON FUNCTION
identity.accept_admin_mfa_step(UUID,UUID,BIGINT)
TO veltora_admin_auth;

REVOKE ALL ON FUNCTION
identity.create_admin_mfa(UUID,UUID,BYTEA)
FROM veltora_admin_auth;

REVOKE ALL ON ALL TABLES IN SCHEMA identity
FROM veltora_admin_auth;

COMMIT;