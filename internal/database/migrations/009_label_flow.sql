ALTER TABLE sheet_formats ADD COLUMN margin_right_mm  REAL NOT NULL DEFAULT 0 CHECK (margin_right_mm >= 0);
ALTER TABLE sheet_formats ADD COLUMN margin_bottom_mm REAL NOT NULL DEFAULT 0 CHECK (margin_bottom_mm >= 0);

-- The remaining space becomes the margin, so every existing format keeps its grid.
UPDATE sheet_formats SET
    margin_right_mm  = round(max(0, 210 - margin_left_mm - columns * label_width_mm - (columns - 1) * gap_x_mm), 2),
    margin_bottom_mm = round(max(0, 297 - margin_top_mm - rows * label_height_mm - (rows - 1) * gap_y_mm), 2);

ALTER TABLE sheet_formats DROP COLUMN columns;
ALTER TABLE sheet_formats DROP COLUMN rows;

-- A changed CHECK needs a new column. A table rebuild would trigger ON DELETE CASCADE.
ALTER TABLE label_templates ADD COLUMN image_place TEXT NOT NULL DEFAULT 'none' CHECK (image_place IN ('none', 'left', 'right', 'top'));
UPDATE label_templates SET image_place = image_position;
ALTER TABLE label_templates DROP COLUMN image_position;
ALTER TABLE label_templates RENAME COLUMN image_place TO image_position;
