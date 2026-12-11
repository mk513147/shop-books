-- 0020_product_groups
--
-- Models of one product ("Classmate Register" in 140, 172 and 240 pages; a pen in blue, black and
-- red) are still separate products: each has its own prices, barcode, SKU and suppliers, exactly as
-- before (one product = one independently sellable unit). A group only ties them together, so they
-- can be added in one go, listed together and opened from one another.
--
--   product_groups      one row per group (no business data: the models carry it)
--   products.group_id   the product's group, or NULL for a product on its own
--
-- Additive only: every existing product keeps group_id NULL. Groups are never deleted (a product
-- may leave its group; an empty group is harmless). Group changes are not audited as product
-- edits: they change no business value and do not bump the product's version.

CREATE TABLE product_groups (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT
);

ALTER TABLE products ADD COLUMN group_id uuid REFERENCES product_groups (id) ON DELETE RESTRICT;

CREATE INDEX products_group_idx ON products (group_id) WHERE group_id IS NOT NULL;

COMMENT ON COLUMN products.group_id IS
  'Models of one product share a group (migration 0020); NULL for a product on its own.';

-- Several models saved in one request (all or nothing) are one idempotent operation. The CHECK
-- list only grows, so the previously deployed application keeps working.
ALTER TABLE idempotency_keys DROP CONSTRAINT idempotency_keys_operation_check;
ALTER TABLE idempotency_keys ADD CONSTRAINT idempotency_keys_operation_check
  CHECK (operation IN ('expense.create', 'supplier_payment.create', 'supplier_payment.allocate',
                       'customer_transaction.create', 'customer_due.settle_all', 'product.create',
                       'product.create_models'));
