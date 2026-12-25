-- @title: Recursive CTE: trees and graphs
-- @level: 3
-- @tags: dql, recursive, hierarchy, tree

WITH RECURSIVE org AS (
    SELECT id, name, manager_id, 1 AS depth, ARRAY[name] AS path
    FROM employees
    WHERE manager_id IS NULL

    UNION ALL

    SELECT e.id, e.name, e.manager_id, org.depth + 1, org.path || e.name
    FROM employees AS e
    JOIN org ON e.manager_id = org.id
    WHERE org.depth < 10
)
SELECT repeat('  ', depth - 1) || name AS tree,
       depth,
       array_to_string(path, ' > ') AS chain
FROM org
ORDER BY path;

WITH RECURSIVE subordinates AS (
    SELECT id, salary FROM employees WHERE id = 2
    UNION ALL
    SELECT e.id, e.salary
    FROM employees AS e
    JOIN subordinates AS s ON e.manager_id = s.id
)
SELECT count(*) - 1 AS reports, sum(salary) AS team_cost
FROM subordinates;

WITH RECURSIVE days AS (
    SELECT date_trunc('day', now())::date - 6 AS day
    UNION ALL
    SELECT day + 1 FROM days WHERE day < current_date
)
SELECT d.day, count(o.id) AS orders
FROM days AS d
LEFT JOIN orders AS o ON o.created_at::date = d.day
GROUP BY d.day
ORDER BY d.day;
