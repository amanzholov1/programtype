-- @title: INSERT, UPDATE, DELETE, RETURNING
-- @level: 1
-- @tags: dml, insert, update, delete, returning

INSERT INTO customers (name, email, country)
VALUES ('Aru', 'aru@example.com', 'KZ')
RETURNING id, created_at;

INSERT INTO products (name, category, price, stock)
VALUES
    ('Go in Action', 'books', 39.90, 12),
    ('Mechanical Keyboard', 'hardware', 129.00, 5),
    ('Postgres Mug', 'merch', 14.50, 40);

INSERT INTO customers (name, email, country)
SELECT 'user' || n, 'user' || n || '@test.dev', 'DE'
FROM generate_series(1, 3) AS n;

UPDATE products
SET price = round(price * 0.9, 2),
    stock = stock - 1
WHERE category = 'books'
  AND stock > 0
RETURNING id, name, price;

UPDATE orders
SET status = 'cancelled'
WHERE status = 'pending'
  AND created_at < now() - INTERVAL '7 days';

DELETE FROM customers
WHERE email LIKE '%@test.dev'
RETURNING id, email;
