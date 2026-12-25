-- @title: EXPLAIN ANALYZE and index tuning
-- @level: 3
-- @tags: performance, explain, analyze, index, covering index

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, total
FROM orders
WHERE customer_id = 42
  AND created_at >= now() - INTERVAL '30 days'
ORDER BY created_at DESC;

CREATE INDEX orders_customer_recent_idx
    ON orders (customer_id, created_at DESC)
    INCLUDE (total);

ANALYZE orders;

EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, total
FROM orders
WHERE customer_id = 42
  AND created_at >= now() - INTERVAL '30 days'
ORDER BY created_at DESC;

EXPLAIN (ANALYZE, COSTS OFF, FORMAT TEXT)
SELECT c.country, count(*)
FROM orders AS o
JOIN customers AS c ON c.id = o.customer_id
WHERE o.status = 'paid'
GROUP BY c.country;

SELECT relname,
       seq_scan,
       idx_scan,
       n_live_tup,
       pg_size_pretty(pg_total_relation_size(relid)) AS size
FROM pg_stat_user_tables
ORDER BY seq_scan DESC
LIMIT 10;

SELECT indexrelname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0
ORDER BY pg_relation_size(indexrelid) DESC;
