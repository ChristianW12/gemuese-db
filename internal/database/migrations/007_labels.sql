-- Labels (Etiketten): sheet formats, templates and their fields.
-- A template never stores values of entries, only which fields are printed. The
-- values are read from the entry when printing, so labels are always current.
-- All measures are in millimeters, the paper is always A4 portrait (210 x 297).
-- SQLite has no boolean type, so flags are 0 (false) or 1 (true).

-- 1. Sheet formats ---------------------------------------------------------

-- Size and grid of the labels on one A4 sheet. Several templates can share one.
CREATE TABLE sheet_formats (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE COLLATE NOCASE,
    label_width_mm  REAL NOT NULL CHECK (label_width_mm > 0),
    label_height_mm REAL NOT NULL CHECK (label_height_mm > 0),
    columns         INTEGER NOT NULL CHECK (columns >= 1),
    rows            INTEGER NOT NULL CHECK (rows >= 1),
    margin_top_mm   REAL NOT NULL DEFAULT 0 CHECK (margin_top_mm >= 0),
    margin_left_mm  REAL NOT NULL DEFAULT 0 CHECK (margin_left_mm >= 0),
    gap_x_mm        REAL NOT NULL DEFAULT 0 CHECK (gap_x_mm >= 0),
    gap_y_mm        REAL NOT NULL DEFAULT 0 CHECK (gap_y_mm >= 0),
    cut_marks       INTEGER NOT NULL DEFAULT 0 CHECK (cut_marks IN (0, 1))
);

-- Starting points; they can be changed or deleted in the app.
INSERT INTO sheet_formats
    (name, label_width_mm, label_height_mm, columns, rows, margin_top_mm, margin_left_mm, gap_x_mm, gap_y_mm, cut_marks)
VALUES
    ('3 x 8 (70 x 37 mm)', 70, 37, 3, 8, 0.5, 0, 0, 0, 0),
    ('3 x 7 (63,5 x 38,1 mm)', 63.5, 38.1, 3, 7, 15.15, 7.21, 2.54, 0, 0),
    ('Zum Ausschneiden 2 x 5 (90 x 50 mm)', 90, 50, 2, 5, 23.5, 15, 0, 0, 1);

-- 2. Templates -------------------------------------------------------------

-- applies_to_all is a separate flag on purpose: when the last assigned type is
-- deleted, the template applies to no type instead of suddenly to every type.
CREATE TABLE label_templates (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sheet_format_id INTEGER NOT NULL REFERENCES sheet_formats (id) ON DELETE RESTRICT,
    applies_to_all  INTEGER NOT NULL DEFAULT 1 CHECK (applies_to_all IN (0, 1)),
    padding_mm      REAL NOT NULL DEFAULT 2 CHECK (padding_mm >= 0),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE INDEX label_templates_sheet_format_id ON label_templates (sheet_format_id);

-- Types a template is made for. Only used when applies_to_all is 0.
CREATE TABLE label_template_types (
    template_id   INTEGER NOT NULL REFERENCES label_templates (id) ON DELETE CASCADE,
    plant_type_id INTEGER NOT NULL REFERENCES plant_types (id) ON DELETE CASCADE,
    PRIMARY KEY (template_id, plant_type_id)
);

CREATE INDEX label_template_types_plant_type_id ON label_template_types (plant_type_id);

-- 3. Fields ----------------------------------------------------------------

-- The lines of a label from top to bottom. hide_if_missing = 1 drops the line
-- when the entry has no value, so the following lines move up.
CREATE TABLE label_template_fields (
    id              INTEGER PRIMARY KEY,
    template_id     INTEGER NOT NULL REFERENCES label_templates (id) ON DELETE CASCADE,
    sort_order      INTEGER NOT NULL,
    kind            TEXT NOT NULL CHECK (kind IN ('name', 'number', 'plant_type', 'available', 'description', 'attribute', 'text')),
    text            TEXT NOT NULL DEFAULT '',
    show_label      INTEGER NOT NULL DEFAULT 0 CHECK (show_label IN (0, 1)),
    hide_if_missing INTEGER NOT NULL DEFAULT 1 CHECK (hide_if_missing IN (0, 1)),
    font_size_pt    REAL NOT NULL DEFAULT 9 CHECK (font_size_pt BETWEEN 4 AND 72),
    bold            INTEGER NOT NULL DEFAULT 0 CHECK (bold IN (0, 1)),
    align           TEXT NOT NULL DEFAULT 'left' CHECK (align IN ('left', 'center', 'right')),
    max_lines       INTEGER NOT NULL DEFAULT 1 CHECK (max_lines BETWEEN 1 AND 20)
);

CREATE INDEX label_template_fields_template_id ON label_template_fields (template_id);

-- Columns shown by a field of kind 'attribute'. "Farbe" of Tomate and "Farbe" of
-- Kartoffel are different attributes; one field can link both of them.
CREATE TABLE label_field_attributes (
    field_id     INTEGER NOT NULL REFERENCES label_template_fields (id) ON DELETE CASCADE,
    attribute_id INTEGER NOT NULL REFERENCES attribute_definitions (id) ON DELETE CASCADE,
    PRIMARY KEY (field_id, attribute_id)
);

CREATE INDEX label_field_attributes_attribute_id ON label_field_attributes (attribute_id);

-- 4. Default template per type ---------------------------------------------

-- Preselected when printing entries of the type. NULL means no default.
ALTER TABLE plant_types ADD COLUMN default_label_template_id INTEGER REFERENCES label_templates (id) ON DELETE SET NULL;

CREATE INDEX plant_types_default_label_template_id ON plant_types (default_label_template_id);
