-- 0018_supplier_labels
--
-- Two different businesses may have the same name ("Sharma Traders" selling stationery and another
-- "Sharma Traders" selling snacks). Until now an active supplier's name had to be unique.
--
--   suppliers.label         optional short tag that tells same-named suppliers apart (a town, or
--                           what they supply). Stored trimmed with single spaces, 1-60 characters.
--   suppliers.display_name  generated: "Sharma Traders (Stationery)", or just the name when there
--                           is no label. Every screen and report shows this, so same-named
--                           suppliers are never confused.
--
-- Uniqueness among ACTIVE suppliers becomes (name, label), both case-insensitive: two active
-- suppliers may share a name only when their labels differ (at most one of them without a label).
--
-- Additive: every existing supplier gets label NULL, so its display_name equals its name and the
-- old rule (unique names) already satisfies the new one. Nothing else changes.

ALTER TABLE suppliers ADD COLUMN label text;

ALTER TABLE suppliers ADD CONSTRAINT suppliers_label_valid CHECK (
  label IS NULL OR (label = btrim(regexp_replace(label, '\s+', ' ', 'g')) AND length(label) BETWEEN 1 AND 60));

ALTER TABLE suppliers ADD COLUMN display_name text GENERATED ALWAYS AS (
  CASE WHEN label IS NULL THEN name ELSE name || ' (' || label || ')' END) STORED;

COMMENT ON COLUMN suppliers.label IS
  'Optional tag that tells same-named suppliers apart, e.g. a town or what they supply (migration 0018).';
COMMENT ON COLUMN suppliers.display_name IS
  'Name with the label in brackets; shown everywhere a supplier is named (migration 0018).';

DROP INDEX suppliers_active_name_unique;
CREATE UNIQUE INDEX suppliers_active_name_label_unique
  ON suppliers (lower(name), lower(coalesce(label, ''))) WHERE is_active;
