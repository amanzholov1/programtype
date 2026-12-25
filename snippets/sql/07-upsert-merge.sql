-- @title: Upsert, UPDATE FROM, MERGE
-- @level: 2
-- @tags: dml, on conflict, upsert, merge, update from

CREATE TABLE inventory (
    sku        text PRIMARY KEY,
    qty        int  NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO inventory (sku, qty)
VALUES ('kbd-01', 10), ('mug-02', 5)
ON CONFLICT (sku) DO UPDATE
SET qty = inventory.qty + EXCLUDED.qty,
    updated_at = now();

INSERT INTO inventory (sku, qty)
VALUES ('kbd-01', 3)
ON CONFLICT (sku) DO NOTHING;

UPDATE products AS p
SET stock = p.stock - s.sold
FROM (
    SELECT product_id, sum(qty) AS sold
    FROM order_items
    GROUP BY product_id
) AS s
WHERE s.product_id = p.id
  AND p.stock >= s.sold;

DELETE FROM order_items AS oi
USING orders AS o
WHERE o.id = oi.order_id
  AND o.status = 'cancelled';

MERGE INTO inventory AS t
USING (VALUES ('kbd-01', 0), ('pen-03', 25)) AS s (sku, qty)
ON t.sku = s.sku
WHEN MATCHED AND s.qty = 0 THEN
    DELETE
WHEN MATCHED THEN
    UPDATE SET qty = s.qty, updated_at = now()
WHEN NOT MATCHED THEN
    INSERT (sku, qty) VALUES (s.sku, s.qty);
