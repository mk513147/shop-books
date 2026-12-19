-- 0021_supplier_search
--
-- Fast supplier search for the supplier picker. Each supplier gets one normalised search document:
-- its name, label, phone (as typed and digits only), and the names of its ACTIVE brands and usual
-- categories. A search matches when EVERY typed word occurs somewhere in that document, so
-- "ramesh pipes" finds Ramesh Traders when Pipes is one of its categories, and "classmate 98765"
-- finds the Classmate supplier with that phone number. One trigram GIN index answers both the
-- word-by-word match and the typo-tolerant fallback ("ramsh" -> Ramesh).
--
-- The document is kept up to date by triggers (supplier edits, brand / category links, and brand /
-- category renames or archiving). Rebuilding is idempotent; nothing else reads or writes the table.
-- Additive only: the previously deployed application never touches it.

CREATE TABLE supplier_search (
  supplier_id  uuid PRIMARY KEY REFERENCES suppliers (id) ON DELETE CASCADE,
  document     text NOT NULL
);

CREATE INDEX supplier_search_document_trgm ON supplier_search USING gin (document gin_trgm_ops);

COMMENT ON TABLE supplier_search IS
  'Trigger-maintained search documents of suppliers (migration 0021): name, label, phone and active brand / category names, normalised with product_search_norm.';

CREATE FUNCTION refresh_supplier_search(ids uuid[]) RETURNS void
  LANGUAGE sql
  AS $$
  INSERT INTO supplier_search (supplier_id, document)
  SELECT s.id,
         product_search_norm(concat_ws(' ',
           s.name,
           s.label,
           s.phone,
           NULLIF(regexp_replace(coalesce(s.phone, ''), '[^0-9]+', '', 'g'), ''),
           (SELECT string_agg(b.name, ' ' ORDER BY b.name)
              FROM supplier_brands sb JOIN brands b ON b.id = sb.brand_id
             WHERE sb.supplier_id = s.id AND b.is_active),
           (SELECT string_agg(c.name, ' ' ORDER BY c.name)
              FROM supplier_categories sc JOIN expense_categories c ON c.id = sc.category_id
             WHERE sc.supplier_id = s.id AND c.is_active)))
    FROM suppliers s
   WHERE s.id = ANY (ids)
  ON CONFLICT (supplier_id) DO UPDATE SET document = EXCLUDED.document
   WHERE supplier_search.document IS DISTINCT FROM EXCLUDED.document
  $$;

CREATE FUNCTION suppliers_refresh_search() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_supplier_search(ARRAY[NEW.id]);
  RETURN NULL;
END;
$$;

CREATE TRIGGER suppliers_search_sync
  AFTER INSERT OR UPDATE OF name, label, phone ON suppliers
  FOR EACH ROW EXECUTE FUNCTION suppliers_refresh_search();

CREATE FUNCTION supplier_links_refresh_search() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM refresh_supplier_search(ARRAY[OLD.supplier_id]);
  ELSE
    PERFORM refresh_supplier_search(ARRAY[NEW.supplier_id]);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER supplier_brands_search_sync
  AFTER INSERT OR DELETE ON supplier_brands
  FOR EACH ROW EXECUTE FUNCTION supplier_links_refresh_search();

CREATE TRIGGER supplier_categories_search_sync
  AFTER INSERT OR DELETE ON supplier_categories
  FOR EACH ROW EXECUTE FUNCTION supplier_links_refresh_search();

CREATE FUNCTION brands_refresh_supplier_search() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_supplier_search(ARRAY(SELECT supplier_id FROM supplier_brands WHERE brand_id = NEW.id));
  RETURN NULL;
END;
$$;

CREATE TRIGGER brands_supplier_search
  AFTER UPDATE OF name, is_active ON brands
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.is_active IS DISTINCT FROM NEW.is_active)
  EXECUTE FUNCTION brands_refresh_supplier_search();

CREATE FUNCTION categories_refresh_supplier_search() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_supplier_search(ARRAY(SELECT supplier_id FROM supplier_categories WHERE category_id = NEW.id));
  RETURN NULL;
END;
$$;

CREATE TRIGGER expense_categories_supplier_search
  AFTER UPDATE OF name, is_active ON expense_categories
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.is_active IS DISTINCT FROM NEW.is_active)
  EXECUTE FUNCTION categories_refresh_supplier_search();

-- Documents of the suppliers that already exist.
SELECT refresh_supplier_search(ARRAY(SELECT id FROM suppliers));
