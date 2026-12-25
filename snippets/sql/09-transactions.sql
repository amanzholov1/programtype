-- @title: Transactions, savepoints, locking
-- @level: 2
-- @tags: tcl, transaction, savepoint, for update, skip locked

BEGIN;
UPDATE products SET stock = stock - 1 WHERE id = 1;
INSERT INTO orders (customer_id, status, total, created_at)
VALUES (1, 'pending', 39.90, now());
SAVEPOINT before_items;
INSERT INTO order_items (order_id, product_id, qty, price)
VALUES (currval('orders_id_seq'), 1, 1, 39.90);
ROLLBACK TO SAVEPOINT before_items;
RELEASE SAVEPOINT before_items;
COMMIT;

BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT sum(total) FROM orders WHERE status = 'paid';
SELECT count(*) FROM orders WHERE status = 'paid';
COMMIT;

CREATE TABLE jobs (
    id      bigserial PRIMARY KEY,
    payload jsonb NOT NULL,
    status  text NOT NULL DEFAULT 'queued',
    run_at  timestamptz NOT NULL DEFAULT now()
);

BEGIN;
WITH next AS (
    SELECT id
    FROM jobs
    WHERE status = 'queued' AND run_at <= now()
    ORDER BY run_at
    LIMIT 10
    FOR UPDATE SKIP LOCKED
)
UPDATE jobs AS j
SET status = 'running'
FROM next
WHERE j.id = next.id
RETURNING j.id, j.payload;
COMMIT;
