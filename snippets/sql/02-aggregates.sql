-- @title: Aggregates, GROUP BY, HAVING
-- @level: 1
-- @tags: dql, group by, having, filter, count

SELECT country, count(*) AS customers
FROM customers
GROUP BY country
ORDER BY customers DESC;

SELECT status,
       count(*) AS orders,
       sum(total) AS revenue,
       round(avg(total), 2) AS avg_check,
       max(total) AS biggest
FROM orders
GROUP BY status
HAVING count(*) > 5
ORDER BY revenue DESC;

SELECT date_trunc('month', created_at) AS month,
       count(*) FILTER (WHERE status = 'paid') AS paid,
       count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
       count(DISTINCT customer_id) AS buyers
FROM orders
GROUP BY 1
ORDER BY 1;

SELECT category,
       count(*) AS products,
       string_agg(name, ', ' ORDER BY price DESC) AS by_price
FROM products
GROUP BY category
HAVING sum(stock) > 0;
