-- Images belonging to an entry. The files live in the images folder;
-- path stores only the file name relative to that folder.
-- entry_id is NULL while an image is imported but its entry is not saved yet.
-- ON DELETE CASCADE removes the image rows when their entry is deleted.
-- SQLite has no boolean type, so is_cover is 0 (false) or 1 (true).

CREATE TABLE images (
    id         INTEGER PRIMARY KEY,
    entry_id   INTEGER REFERENCES entries (id) ON DELETE CASCADE,
    path       TEXT NOT NULL UNIQUE,
    is_cover   INTEGER NOT NULL DEFAULT 0 CHECK (is_cover IN (0, 1)),
    updated_at TEXT NOT NULL
);

CREATE INDEX images_entry_id ON images (entry_id);

-- At most one cover image per entry.
CREATE UNIQUE INDEX images_one_cover_per_entry ON images (entry_id) WHERE is_cover = 1;
