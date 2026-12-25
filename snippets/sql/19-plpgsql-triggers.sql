-- @title: PL/pgSQL functions and triggers
-- @level: 3
-- @tags: plpgsql, trigger, function, audit

CREATE TABLE audit_log (
    id         bigserial PRIMARY KEY,
    table_name text        NOT NULL,
    op         text        NOT NULL,
    row_id     bigint,
    old_row    jsonb,
    new_row    jsonb,
    changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE products ADD COLUMN updated_at timestamptz;

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION audit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO audit_log (table_name, op, row_id, old_row, new_row)
    VALUES (
        TG_TABLE_NAME,
        TG_OP,
        COALESCE(NEW.id, OLD.id),
        CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
        CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END
    );
    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER products_touch
    BEFORE UPDATE ON products
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER products_audit
    AFTER INSERT OR UPDATE OR DELETE ON products
    FOR EACH ROW EXECUTE FUNCTION audit();

CREATE OR REPLACE FUNCTION restock(p_id bigint, amount int)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE
    new_stock int;
BEGIN
    IF amount <= 0 THEN
        RAISE EXCEPTION 'amount must be positive, got %', amount;
    END IF;
    UPDATE products SET stock = stock + amount
    WHERE id = p_id
    RETURNING stock INTO new_stock;
    RETURN new_stock;
END;
$$;

SELECT restock(1, 10);
SELECT op, row_id, new_row ->> 'stock' AS stock FROM audit_log;
