-- @title: ALTER TABLE, types and indexes
-- @level: 2
-- @tags: ddl, alter table, enum, index, migration

CREATE TYPE order_status AS ENUM ('pending', 'paid', 'shipped', 'cancelled');

ALTER TABLE orders
    ADD COLUMN note text,
    ADD COLUMN shipped_at timestamptz,
    ADD CONSTRAINT orders_total_positive CHECK (total >= 0);

ALTER TABLE orders
    ALTER COLUMN status TYPE order_status USING status::order_status,
    ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE customers RENAME COLUMN name TO full_name;
ALTER TABLE customers ALTER COLUMN country SET NOT NULL;
ALTER TABLE orders DROP COLUMN IF EXISTS note;

CREATE INDEX CONCURRENTLY IF NOT EXISTS orders_customer_created_idx
    ON orders (customer_id, created_at DESC);

CREATE UNIQUE INDEX customers_email_lower_idx
    ON customers (lower(email));

CREATE INDEX orders_pending_idx ON orders (created_at)
    WHERE status = 'pending';

CREATE INDEX products_name_prefix_idx ON products
    USING btree (name text_pattern_ops);

COMMENT ON COLUMN orders.shipped_at IS 'set when the parcel leaves';
