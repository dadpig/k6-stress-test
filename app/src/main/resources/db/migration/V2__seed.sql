INSERT INTO users (name, email)
SELECT 'User ' || n, 'user' || n || '@example.com'
FROM generate_series(1, 100) AS n;

INSERT INTO products (name, description, price_cents, stock)
SELECT
  'Product ' || n,
  'Sample product description ' || n,
  (random() * 9900 + 100)::BIGINT,
  (random() * 500 + 50)::INT
FROM generate_series(1, 1000) AS n;
