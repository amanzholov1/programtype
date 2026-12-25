-- @title: JSONB: operators, GIN, aggregation
-- @level: 2
-- @tags: jsonb, gin index, json, containment

SELECT id,
       payload ->> 'page' AS page,
       payload -> 'device' ->> 'os' AS os,
       (payload ->> 'duration_ms')::int AS duration
FROM events
WHERE type = 'page_view'
  AND payload @> '{"device": {"os": "ios"}}'
ORDER BY created_at DESC
LIMIT 20;

CREATE INDEX events_payload_gin ON events USING gin (payload jsonb_path_ops);

SELECT payload ->> 'page' AS page, count(*)
FROM events
WHERE payload ? 'utm'
GROUP BY 1
ORDER BY 2 DESC;

UPDATE events
SET payload = jsonb_set(payload, '{device,seen}', 'true'::jsonb)
WHERE id = 1;

SELECT c.id,
       jsonb_build_object(
           'name', c.name,
           'orders', COALESCE(jsonb_agg(
               jsonb_build_object('id', o.id, 'total', o.total)
               ORDER BY o.created_at
           ) FILTER (WHERE o.id IS NOT NULL), '[]'::jsonb)
       ) AS doc
FROM customers AS c
LEFT JOIN orders AS o ON o.customer_id = c.id
GROUP BY c.id
LIMIT 5;

SELECT e.id, tag
FROM events AS e,
     jsonb_array_elements_text(e.payload -> 'tags') AS tag
WHERE jsonb_typeof(e.payload -> 'tags') = 'array';
