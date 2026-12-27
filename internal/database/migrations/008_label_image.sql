-- Labels can show the cover image of the entry next to the text.
-- It is a setting of the template and not a field, because it stands beside the
-- lines and not between them. Existing templates start without an image.

ALTER TABLE label_templates ADD COLUMN image_position TEXT NOT NULL DEFAULT 'none' CHECK (image_position IN ('none', 'left', 'right'));

-- Edge length of the square image.
ALTER TABLE label_templates ADD COLUMN image_size_mm REAL NOT NULL DEFAULT 20 CHECK (image_size_mm BETWEEN 5 AND 200);

-- 1: the text uses the full width when the entry has no image. 0: the space stays free.
ALTER TABLE label_templates ADD COLUMN image_hide_if_missing INTEGER NOT NULL DEFAULT 1 CHECK (image_hide_if_missing IN (0, 1));
