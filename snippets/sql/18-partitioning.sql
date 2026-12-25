-- @title: Declarative partitioning
-- @level: 3
-- @tags: ddl, partition, range, list, maintenance

CREATE TABLE metrics (
    id          bigint GENERATED ALWAYS AS IDENTITY,
    device_id   int         NOT NULL,
    recorded_at timestamptz NOT NULL,
    value       double precision NOT NULL,
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE metrics_2026_11 PARTITION OF metrics
    FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE metrics_2026_12 PARTITION OF metrics
    FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE metrics_default PARTITION OF metrics DEFAULT;

CREATE INDEX ON metrics (device_id, recorded_at DESC);

INSERT INTO metrics (device_id, recorded_at, value)
SELECT (random() * 10)::int,
       timestamptz '2026-11-01' + random() * INTERVAL '60 days',
       random() * 100
FROM generate_series(1, 10000);

EXPLAIN (COSTS OFF)
SELECT device_id, avg(value)
FROM metrics
WHERE recorded_at >= '2026-12-01'
GROUP BY device_id;

SELECT tableoid::regclass AS partition, count(*)
FROM metrics
GROUP BY 1
ORDER BY 1;

ALTER TABLE metrics DETACH PARTITION metrics_2026_11;
DROP TABLE metrics_2026_11;
