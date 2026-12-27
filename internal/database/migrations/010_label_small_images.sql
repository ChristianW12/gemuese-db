-- Labels can show a row of small additional images below the cover image.
-- 0 turns the row off, so existing templates stay unchanged.
ALTER TABLE label_templates ADD COLUMN small_image_count INTEGER NOT NULL DEFAULT 0 CHECK (small_image_count BETWEEN 0 AND 5);

-- Largest edge length of a small square image.
ALTER TABLE label_templates ADD COLUMN small_image_size_mm REAL NOT NULL DEFAULT 8 CHECK (small_image_size_mm BETWEEN 4 AND 30);
