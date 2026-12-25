-- @title: Row level security
-- @level: 3
-- @tags: dcl, rls, policy, multi-tenant, security

CREATE TABLE documents (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tenant_id int    NOT NULL,
    owner     text   NOT NULL DEFAULT current_user,
    title     text   NOT NULL,
    is_public boolean NOT NULL DEFAULT false
);

CREATE ROLE tenant_user NOLOGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON documents TO tenant_user;

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON documents
    USING (tenant_id = current_setting('app.tenant_id')::int)
    WITH CHECK (tenant_id = current_setting('app.tenant_id')::int);

CREATE POLICY public_read ON documents
    FOR SELECT
    USING (is_public);

CREATE POLICY owner_delete ON documents
    AS RESTRICTIVE
    FOR DELETE
    TO tenant_user
    USING (owner = current_user);

INSERT INTO documents (tenant_id, title, is_public)
VALUES (1, 'roadmap', false), (2, 'pricing', true), (2, 'secrets', false);

BEGIN;
SET LOCAL ROLE tenant_user;
SELECT set_config('app.tenant_id', '1', true);
SELECT id, tenant_id, title FROM documents ORDER BY id;
COMMIT;
