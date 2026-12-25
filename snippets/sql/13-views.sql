-- @title: Views and materialized views
-- @level: 2
-- @tags: ddl, view, materialized view, refresh

CREATE VIEW active_customers AS
SELECT c.id, c.name, c.email, max(o.created_at) AS last_order
FROM customers AS c
JOIN orders AS o ON o.customer_id = c.id
WHERE o.created_at > now() - INTERVAL '90 days'
GROUP BY c.id;

CREATE OR REPLACE VIEW paid_orders AS
SELECT id, customer_id, total, created_at
FROM orders
WHERE status = 'paid'
WITH CHECK OPTION;

CREATE MATERIALIZED VIEW sales_by_month AS
SELECT date_trunc('month', o.created_at)::date AS month,
       p.category,
       sum(oi.qty * oi.price) AS revenue,
       count(DISTINCT o.customer_id) AS buyers
FROM orders AS o
JOIN order_items AS oi ON oi.order_id = o.id
JOIN products AS p ON p.id = oi.product_id
WHERE o.status = 'paid'
GROUP BY 1, 2
WITH DATA;

CREATE UNIQUE INDEX sales_by_month_key
    ON sales_by_month (month, category);

REFRESH MATERIALIZED VIEW CONCURRENTLY sales_by_month;

SELECT month, category, revenue
FROM sales_by_month
ORDER BY month DESC, revenue DESC;
