-- 0019_category_product_specs
--
-- Each product category lists the specifications its products have, so the product form asks only
-- for what fits: a notebook has Size, Pages, GSM, Binding and Ruling; a pen has Ink colour, Tip size
-- and Type; an ice cream has Flavour, Quantity (ml) and Pack type.
--
--   expense_categories.product_specs   JSON array (at most 12) of
--     { "key": "page_count", "label": "Pages", "type": "number", "unit": null,
--       "options": [], "varies": true }
--   key      "size" | "page_count" | "gsm" | "binding" are stored in the product's own columns (as
--            before); any other key (lower-case letters, digits, "_") is stored in
--            products.attributes under that key, which product search already covers.
--   type     "text" or "number" (only how the field is typed in; values are never interpreted).
--   unit     shown after the field ("mm", "ml", "g"), or null.
--   options  suggestions offered while typing (free text is always allowed).
--   varies   pre-ticked as "differs between models" when several models are added at once.
--   An empty list means "no list yet": the product form then shows the general fields, as before.
--
-- The application validates the list (modules/categories/productSpecs.ts); the database only bounds its shape.
-- Existing products are not changed. Categories whose name clearly says what they hold get a
-- starting list below (only when their list is still empty); every list can be edited on the
-- Categories page, where the same templates are offered.

ALTER TABLE expense_categories ADD COLUMN product_specs jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE expense_categories ADD CONSTRAINT expense_categories_product_specs_valid CHECK (
  jsonb_typeof(product_specs) = 'array'
  AND jsonb_array_length(product_specs) <= 12
  AND pg_column_size(product_specs) <= 8192);

COMMENT ON COLUMN expense_categories.product_specs IS
  'Specifications asked for on products of this category (migration 0019). Empty = general fields.';

-- Starting lists, chosen by the category name (first match wins; case ignored).
WITH templates (pattern, priority, specs) AS (
  VALUES
  ('(note ?books?|\mcop(y|ies)\M|registers?|diar(y|ies)|exercise|long ?books?|drawing ?books?|scrap ?books?)', 1, $json$[
    {"key":"size","label":"Size","type":"text","unit":null,"options":["A4","A5","B5","Long","Small"],"varies":false},
    {"key":"page_count","label":"Pages","type":"number","unit":null,"options":[],"varies":true},
    {"key":"gsm","label":"GSM (paper weight)","type":"number","unit":null,"options":[],"varies":false},
    {"key":"binding","label":"Binding","type":"text","unit":null,"options":["spiral","stapled","hardbound","perfect bound","pad"],"varies":false},
    {"key":"ruling","label":"Ruling","type":"text","unit":null,"options":["Single line","Four line","Square","Plain","Double line"],"varies":false}
  ]$json$::jsonb),
  ('(\mpens?\M|pencil|marker|highlighter|refill)', 2, $json$[
    {"key":"ink_colour","label":"Ink colour","type":"text","unit":null,"options":["Blue","Black","Red","Green"],"varies":true},
    {"key":"tip_size","label":"Tip size","type":"text","unit":"mm","options":["0.5","0.6","0.7","1.0"],"varies":false},
    {"key":"pen_type","label":"Type","type":"text","unit":null,"options":["Ball","Gel","Fountain","Roller","Pencil","Marker"],"varies":false}
  ]$json$::jsonb),
  ('(ice ?cream|kulfi|frozen dessert)', 3, $json$[
    {"key":"flavour","label":"Flavour","type":"text","unit":null,"options":["Vanilla","Chocolate","Strawberry","Butterscotch","Mango","Kesar Pista"],"varies":true},
    {"key":"quantity","label":"Quantity","type":"number","unit":"ml","options":[],"varies":true},
    {"key":"pack_type","label":"Pack type","type":"text","unit":null,"options":["Cup","Cone","Stick","Brick","Tub","Family pack"],"varies":false}
  ]$json$::jsonb),
  ('(snacks?|chips|biscuits?|namkeen|chocolates?|cand(y|ies)|toffees?|\msweets?\M)', 4, $json$[
    {"key":"flavour","label":"Flavour","type":"text","unit":null,"options":[],"varies":true},
    {"key":"net_weight","label":"Net weight","type":"number","unit":"g","options":[],"varies":true}
  ]$json$::jsonb),
  ('(\mdrinks?\M|beverages?|juices?|\msoda\M)', 5, $json$[
    {"key":"flavour","label":"Flavour","type":"text","unit":null,"options":[],"varies":true},
    {"key":"quantity","label":"Quantity","type":"number","unit":"ml","options":[],"varies":true},
    {"key":"container","label":"Container","type":"text","unit":null,"options":["Bottle","Can","Tetra pack","Glass bottle"],"varies":false}
  ]$json$::jsonb),
  ('(\mtoys?\M|\mgames?\M|puzzle)', 6, $json$[
    {"key":"age_group","label":"Age group","type":"text","unit":null,"options":["0-2 years","3-5 years","6-8 years","9+ years"],"varies":false},
    {"key":"material","label":"Material","type":"text","unit":null,"options":["Plastic","Wood","Soft toy","Metal"],"varies":false},
    {"key":"colour","label":"Colour","type":"text","unit":null,"options":[],"varies":true}
  ]$json$::jsonb),
  ('(\mbooks?\M|text ?books?|\mguides?\M|novels?)', 7, $json$[
    {"key":"class","label":"Class","type":"text","unit":null,"options":[],"varies":true},
    {"key":"subject","label":"Subject","type":"text","unit":null,"options":[],"varies":true},
    {"key":"publisher","label":"Publisher","type":"text","unit":null,"options":[],"varies":false},
    {"key":"language","label":"Language","type":"text","unit":null,"options":["English","Hindi"],"varies":false},
    {"key":"page_count","label":"Pages","type":"number","unit":null,"options":[],"varies":false}
  ]$json$::jsonb),
  ('(stationery|stationary|\marts?\M|craft)', 8, $json$[
    {"key":"colour","label":"Colour","type":"text","unit":null,"options":[],"varies":true},
    {"key":"size","label":"Size","type":"text","unit":null,"options":["A3","A4","A5","Small","Medium","Large"],"varies":false},
    {"key":"material","label":"Material","type":"text","unit":null,"options":[],"varies":false}
  ]$json$::jsonb)
),
chosen AS (
  SELECT DISTINCT ON (c.id) c.id, t.specs
    FROM expense_categories c
    JOIN templates t ON lower(c.name) ~ t.pattern
   WHERE c.product_specs = '[]'::jsonb
   ORDER BY c.id, t.priority
)
UPDATE expense_categories c
   SET product_specs = chosen.specs
  FROM chosen
 WHERE c.id = chosen.id;
