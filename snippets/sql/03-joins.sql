-- @title: JOINs: inner, left, anti, self
-- @level: 1
-- @tags: dql, join, left join, anti join, exists

SELECT o.id, c.name, o.total, o.status
FROM orders AS o
JOIN customers AS c ON c.id = o.customer_id
WHERE o.status = 'paid'
ORDER BY o.total DESC
LIMIT 10;

SELECT c.name, count(o.id) AS orders, COALESCE(sum(o.total), 0) AS spent
FROM customers AS c
LEFT JOIN orders AS o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY spent DESC;

SELECT p.name, sum(oi.qty) AS sold
FROM order_items AS oi
JOIN orders AS o ON o.id = oi.order_id
JOIN products AS p ON p.id = oi.product_id
WHERE o.status = 'paid'
GROUP BY p.name
ORDER BY sold DESC;

SELECT c.id, c.name
FROM customers AS c
WHERE NOT EXISTS (
    SELECT 1
    FROM orders AS o
    WHERE o.customer_id = c.id
);

SELECT e.name AS employee, m.name AS manager
FROM employees AS e
LEFT JOIN employees AS m ON m.id = e.manager_id
ORDER BY manager NULLS FIRST, employee;
