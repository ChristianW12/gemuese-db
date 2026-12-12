-- Dynamic schema: every fruit or vegetable type (plant_types) defines its own
-- attributes (attribute_definitions); entries store their values in
-- entry_attribute_values.
--
-- Existing data is moved over without loss:
--   varieties  -> plant_types (same ids and names)
--   colors     -> select attribute "Farbe" per type, with its used values as options
--   genera     -> select attribute "Gattung" per type, with its used values as options
--
-- Important: entries is never dropped and recreated. With foreign keys enabled,
-- DROP TABLE entries would delete all images through ON DELETE CASCADE. The
-- columns are changed with ALTER TABLE instead, so entries and images keep
-- all rows and ids.

-- 1. New tables ------------------------------------------------------------

CREATE TABLE plant_types (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);

-- field_type controls the input field, validation and filtering.
-- sort_order is the position in the form and the detail view.
CREATE TABLE attribute_definitions (
    id            INTEGER PRIMARY KEY,
    plant_type_id INTEGER NOT NULL REFERENCES plant_types (id) ON DELETE CASCADE,
    name          TEXT NOT NULL COLLATE NOCASE,
    field_type    TEXT NOT NULL CHECK (field_type IN ('text', 'number', 'date', 'boolean', 'select')),
    sort_order    INTEGER NOT NULL DEFAULT 0,
    UNIQUE (plant_type_id, name)
);

-- Values offered by select attributes, e.g. "festkochend" for "Kochtyp".
CREATE TABLE attribute_options (
    id           INTEGER PRIMARY KEY,
    attribute_id INTEGER NOT NULL REFERENCES attribute_definitions (id) ON DELETE CASCADE,
    name         TEXT NOT NULL COLLATE NOCASE,
    UNIQUE (attribute_id, name)
);

-- One row per filled field. An empty field has no row.
-- value holds text, number, date (YYYY-MM-DD) and boolean ('1'/'0');
-- option_id is set for select attributes.
-- option_id uses the default NO ACTION instead of RESTRICT: the check runs at the
-- end of the statement, so deleting an attribute can cascade to its options and
-- values together, while deleting a single option that is still used fails.
CREATE TABLE entry_attribute_values (
    id           INTEGER PRIMARY KEY,
    entry_id     INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    attribute_id INTEGER NOT NULL REFERENCES attribute_definitions (id) ON DELETE CASCADE,
    value        TEXT NOT NULL DEFAULT '',
    option_id    INTEGER REFERENCES attribute_options (id),
    UNIQUE (entry_id, attribute_id)
);

CREATE INDEX entry_attribute_values_attribute_id ON entry_attribute_values (attribute_id);
CREATE INDEX entry_attribute_values_option_id ON entry_attribute_values (option_id);

-- 2. Varieties become plant types -----------------------------------------

INSERT INTO plant_types (id, name)
SELECT id, name FROM varieties;

-- Every entry needs a type. Entries without a variety get the type "Allgemein".
INSERT INTO plant_types (name)
SELECT 'Allgemein'
WHERE EXISTS (SELECT 1 FROM entries WHERE variety_id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM plant_types WHERE name = 'Allgemein');

-- 3. Link entries to their type -------------------------------------------

-- A new column with REFERENCES must default to NULL; the triggers at the end
-- make sure it is never NULL again.
ALTER TABLE entries ADD COLUMN plant_type_id INTEGER REFERENCES plant_types (id) ON DELETE RESTRICT;

UPDATE entries
SET plant_type_id = COALESCE(variety_id, (SELECT id FROM plant_types WHERE name = 'Allgemein'));

-- 4. Colors become the select attribute "Farbe" ---------------------------

INSERT INTO attribute_definitions (plant_type_id, name, field_type, sort_order)
SELECT DISTINCT plant_type_id, 'Farbe', 'select', 1
FROM entries
WHERE color_id IS NOT NULL;

INSERT INTO attribute_options (attribute_id, name)
SELECT DISTINCT a.id, c.name
FROM entries e
JOIN colors c ON c.id = e.color_id
JOIN attribute_definitions a ON a.plant_type_id = e.plant_type_id AND a.name = 'Farbe';

INSERT INTO entry_attribute_values (entry_id, attribute_id, value, option_id)
SELECT e.id, a.id, '', o.id
FROM entries e
JOIN colors c ON c.id = e.color_id
JOIN attribute_definitions a ON a.plant_type_id = e.plant_type_id AND a.name = 'Farbe'
JOIN attribute_options o ON o.attribute_id = a.id AND o.name = c.name;

-- 5. Genera become the select attribute "Gattung" -------------------------

INSERT INTO attribute_definitions (plant_type_id, name, field_type, sort_order)
SELECT DISTINCT plant_type_id, 'Gattung', 'select', 2
FROM entries
WHERE genus_id IS NOT NULL;

INSERT INTO attribute_options (attribute_id, name)
SELECT DISTINCT a.id, g.name
FROM entries e
JOIN genera g ON g.id = e.genus_id
JOIN attribute_definitions a ON a.plant_type_id = e.plant_type_id AND a.name = 'Gattung';

INSERT INTO entry_attribute_values (entry_id, attribute_id, value, option_id)
SELECT e.id, a.id, '', o.id
FROM entries e
JOIN genera g ON g.id = e.genus_id
JOIN attribute_definitions a ON a.plant_type_id = e.plant_type_id AND a.name = 'Gattung'
JOIN attribute_options o ON o.attribute_id = a.id AND o.name = g.name;

-- 6. Remove the old columns and lookup tables -----------------------------

-- Indexed columns cannot be dropped, so the indexes go first.
DROP INDEX entries_variety_id;
DROP INDEX entries_genus_id;
DROP INDEX entries_color_id;

ALTER TABLE entries DROP COLUMN variety_id;
ALTER TABLE entries DROP COLUMN genus_id;
ALTER TABLE entries DROP COLUMN color_id;

CREATE INDEX entries_plant_type_id ON entries (plant_type_id);

DROP TABLE varieties;
DROP TABLE genera;
DROP TABLE colors;

-- 7. plant_type_id is required --------------------------------------------

-- ALTER TABLE cannot add NOT NULL to an existing column. These triggers
-- enforce it without recreating the table (which would delete the images).
CREATE TRIGGER entries_plant_type_required_insert
BEFORE INSERT ON entries
WHEN NEW.plant_type_id IS NULL
BEGIN
    SELECT RAISE(ABORT, 'plant_type_id is required');
END;

CREATE TRIGGER entries_plant_type_required_update
BEFORE UPDATE OF plant_type_id ON entries
WHEN NEW.plant_type_id IS NULL
BEGIN
    SELECT RAISE(ABORT, 'plant_type_id is required');
END;
