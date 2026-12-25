-- @title: LATERAL and top-N per group
-- @level: 3
-- @tags: dql, lateral, top-n, generate_series

SELECT c.id, c.name, last3.id AS order_id, last3.total, last3.created_at
FROM customers AS c
CROSS JOIN LATERAL (
    SELECT o.id, o.total, o.created_at
    FROM orders AS o
    WHERE o.customer_id = c.id
    ORDER BY o.created_at DESC
    LIMIT 3
) AS last3
ORDER BY c.id, last3.created_at DESC;

SELECT p.category, top.name, top.sold
FROM (SELECT DISTINCT category FROM products) AS p
LEFT JOIN LATERAL (
    SELECT pr.name, sum(oi.qty) AS sold
    FROM products AS pr
    JOIN order_items AS oi ON oi.product_id = pr.id
    WHERE pr.category = p.category
    GROUP BY pr.name
    ORDER BY sold DESC
    LIMIT 1
) AS top ON true;

SELECT h.hour, COALESCE(s.events, 0) AS events
FROM generate_series(
    date_trunc('hour', now()) - INTERVAL '23 hours',
    date_trunc('hour', now()),
    INTERVAL '1 hour'
) AS h(hour)
LEFT JOIN LATERAL (
    SELECT count(*) AS events
    FROM events AS e
    WHERE e.created_at >= h.hour
      AND e.created_at < h.hour + INTERVAL '1 hour'
) AS s ON true
ORDER BY h.hour;
