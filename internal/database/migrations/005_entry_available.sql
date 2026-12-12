-- Availability of an entry: whether the fruit or vegetable is currently available.
-- Every entry has this field, independent of its plant type, so it is a column of
-- entries and not a dynamic attribute. SQLite has no boolean type, so the value is
-- 0 (not available) or 1 (available). Existing entries start as available.

ALTER TABLE entries ADD COLUMN available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1));
