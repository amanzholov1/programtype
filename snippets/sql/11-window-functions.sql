-- @title: Window functions
-- @level: 2
-- @tags: dql, window, row_number, lag, running total

SELECT name,
       department,
       salary,
       rank() OVER w AS dept_rank,
       salary - avg(salary) OVER (PARTITION BY department) AS vs_avg,
       round(100.0 * salary / sum(salary) OVER (), 1) AS pct_payroll
FROM employees
WINDOW w AS (PARTITION BY department ORDER BY salary DESC)
ORDER BY department, dept_rank;

WITH daily AS (
    SELECT created_at::date AS day, sum(total) AS revenue
    FROM orders
    WHERE status = 'paid'
    GROUP BY 1
)
SELECT day,
       revenue,
       sum(revenue) OVER (ORDER BY day) AS running_total,
       round(avg(revenue) OVER (
           ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
       ), 2) AS avg_7d,
       revenue - lag(revenue) OVER (ORDER BY day) AS delta
FROM daily
ORDER BY day;

SELECT *
FROM (
    SELECT o.*,
           row_number() OVER (
               PARTITION BY customer_id ORDER BY created_at DESC
           ) AS rn
    FROM orders AS o
) AS t
WHERE rn = 1;

SELECT customer_id,
       created_at,
       first_value(total) OVER p AS first_total,
       ntile(4) OVER (ORDER BY total) AS quartile
FROM orders
WINDOW p AS (PARTITION BY customer_id ORDER BY created_at);
