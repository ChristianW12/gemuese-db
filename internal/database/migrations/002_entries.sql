-- Fruit and vegetable entries.
-- Variety, genus and color are optional. ON DELETE RESTRICT prevents deleting
-- a lookup value that is still used by an entry.
-- Timestamps are stored as ISO 8601 text because SQLite has no date type.

CREATE TABLE entries (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    variety_id  INTEGER REFERENCES varieties (id) ON DELETE RESTRICT,
    genus_id    INTEGER REFERENCES genera (id) ON DELETE RESTRICT,
    color_id    INTEGER REFERENCES colors (id) ON DELETE RESTRICT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE INDEX entries_variety_id ON entries (variety_id);
CREATE INDEX entries_genus_id ON entries (genus_id);
CREATE INDEX entries_color_id ON entries (color_id);
