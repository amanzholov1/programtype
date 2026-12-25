-- @title: CREATE TABLE with constraints
-- @level: 1
-- @tags: ddl, create table, constraints, foreign key

CREATE TABLE accounts (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email      text        NOT NULL UNIQUE,
    username   varchar(32) NOT NULL,
    balance    numeric(12, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
    is_active  boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    title      text   NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    body       text,
    published  boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tags (
    id   int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE
);

CREATE TABLE post_tags (
    post_id bigint REFERENCES posts (id) ON DELETE CASCADE,
    tag_id  int    REFERENCES tags (id) ON DELETE RESTRICT,
    PRIMARY KEY (post_id, tag_id)
);

CREATE INDEX posts_account_id_idx ON posts (account_id);
CREATE INDEX posts_published_idx ON posts (created_at DESC)
    WHERE published;
