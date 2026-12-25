-- @title: CTE chains
-- @level: 2
-- @tags: dql, cte, with, subquery

WITH paid AS (
    SELECT customer_id, total, created_at
    FROM orders
    WHERE status = 'paid'
),
per_customer AS (
    SELECT customer_id,
           count(*) AS orders,
           sum(total) AS revenue,
           min(created_at) AS first_order
    FROM paid
    GROUP BY customer_id
),
ranked AS (
    SELECT *,
           revenue / sum(revenue) OVER () AS share
    FROM per_customer
)
SELECT c.name,
       r.orders,
       r.revenue,
       round(r.share * 100, 1) AS pct,
       r.first_order::date
FROM ranked AS r
JOIN customers AS c ON c.id = r.customer_id
WHERE r.share > 0.01
ORDER BY r.revenue DESC;

WITH archived AS (
    DELETE FROM orders
    WHERE status = 'cancelled'
      AND created_at < now() - INTERVAL '1 year'
    RETURNING id, customer_id, total
)
SELECT count(*) AS removed, COALESCE(sum(total), 0) AS lost
FROM archived;
