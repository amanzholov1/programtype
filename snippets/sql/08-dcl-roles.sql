-- @title: Roles, GRANT, REVOKE
-- @level: 2
-- @tags: dcl, grant, revoke, roles, privileges

CREATE ROLE app_readonly NOLOGIN;
CREATE ROLE app_writer NOLOGIN;
CREATE ROLE analyst LOGIN PASSWORD 'change-me' CONNECTION LIMIT 5;
CREATE ROLE api_service LOGIN PASSWORD 'change-me' IN ROLE app_writer;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_readonly, app_writer;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON ALL TABLES IN SCHEMA public TO app_writer;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_writer;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO app_readonly;

GRANT app_readonly TO analyst;
GRANT SELECT (id, name, country) ON customers TO analyst;
REVOKE DELETE ON orders FROM app_writer;

ALTER ROLE analyst SET statement_timeout = '30s';
ALTER ROLE analyst VALID UNTIL '2030-01-01';
