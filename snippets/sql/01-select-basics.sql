-- @title: SELECT basics
-- @level: 1
-- @tags: dql, select, where, order by, case

SELECT id, name, email
FROM customers
WHERE country = 'KZ'
ORDER BY created_at DESC
LIMIT 10;

SELECT name, category, price
FROM products
WHERE price BETWEEN 10 AND 100
  AND category IN ('books', 'games')
  AND name ILIKE '%go%'
ORDER BY price DESC, name;

SELECT DISTINCT country
FROM customers
WHERE email LIKE '%@gmail.com'
ORDER BY country;

SELECT id,
       total,
       CASE
           WHEN total >= 500 THEN 'large'
           WHEN total >= 100 THEN 'medium'
           ELSE 'small'
       END AS size
FROM orders
WHERE status <> 'cancelled'
  AND created_at >= now() - INTERVAL '30 days'
ORDER BY total DESC
LIMIT 20 OFFSET 20;

SELECT name, COALESCE(category, 'other') AS category
FROM products
WHERE stock IS NULL OR stock = 0;
