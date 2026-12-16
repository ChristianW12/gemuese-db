-- User-chosen identifier of an entry for easier real-world management (e.g. labels or containers).
-- Every entry has this field, independent of its plant type, so it is a column of
-- entries and not a dynamic attribute. It is optional, free text and not unique.

ALTER TABLE entries ADD COLUMN number TEXT NOT NULL DEFAULT '';
