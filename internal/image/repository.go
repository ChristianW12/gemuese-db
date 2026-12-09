package image

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"gemuese-db/internal/database"
)

// Repository contains the SQL for the images table.
type Repository struct {
	db database.DBTX
}

// NewRepository creates a repository working on db.
func NewRepository(db database.DBTX) *Repository {
	return &Repository{db: db}
}

// WithTx returns a copy of the repository that runs its queries inside tx.
func (r *Repository) WithTx(tx *sql.Tx) *Repository {
	return &Repository{db: tx}
}

// now returns the current time as ISO 8601 text in UTC.
func now() string {
	return time.Now().UTC().Format(time.RFC3339)
}

// InsertUnassigned stores a newly imported file that has no entry yet (entry_id NULL).
func (r *Repository) InsertUnassigned(ctx context.Context, filename string) (Image, error) {
	ts := now()
	res, err := r.db.ExecContext(ctx,
		"INSERT INTO images (path, is_cover, updated_at) VALUES (?, 0, ?)", filename, ts)
	if err != nil {
		return Image{}, fmt.Errorf("insert image: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Image{}, err
	}
	return Image{ID: id, URL: URLFor(filename), UpdatedAt: ts, Filename: filename}, nil
}

// ListByEntry returns the images of an entry, cover first, then in import order.
func (r *Repository) ListByEntry(ctx context.Context, entryID int64) ([]Image, error) {
	return r.query(ctx,
		"SELECT id, path, is_cover, updated_at FROM images WHERE entry_id = ? ORDER BY is_cover DESC, id",
		entryID)
}

// ListUnassigned returns all images that were imported but never saved with an entry.
func (r *Repository) ListUnassigned(ctx context.Context) ([]Image, error) {
	return r.query(ctx, "SELECT id, path, is_cover, updated_at FROM images WHERE entry_id IS NULL")
}

// AllFilenames returns the file names of all images in the database.
func (r *Repository) AllFilenames(ctx context.Context) (map[string]bool, error) {
	imgs, err := r.query(ctx, "SELECT id, path, is_cover, updated_at FROM images")
	if err != nil {
		return nil, err
	}
	names := make(map[string]bool, len(imgs))
	for _, img := range imgs {
		names[img.Filename] = true
	}
	return names, nil
}

// DeleteUnassigned removes the given images, but only those without an entry.
// It returns the file names of the deleted rows so the files can be removed too.
func (r *Repository) DeleteUnassigned(ctx context.Context, ids []int64) ([]string, error) {
	return r.deleteWhere(ctx, "entry_id IS NULL AND id IN ("+placeholders(len(ids))+")", toArgs(ids)...)
}

// DeleteFromEntryExcept removes all images of an entry that are not in keep.
// It returns the file names of the deleted rows.
func (r *Repository) DeleteFromEntryExcept(ctx context.Context, entryID int64, keep []int64) ([]string, error) {
	if len(keep) == 0 {
		return r.deleteWhere(ctx, "entry_id = ?", entryID)
	}
	args := append([]any{entryID}, toArgs(keep)...)
	return r.deleteWhere(ctx, "entry_id = ? AND id NOT IN ("+placeholders(len(keep))+")", args...)
}

// FilenamesByEntry returns the file names of all images of an entry.
func (r *Repository) FilenamesByEntry(ctx context.Context, entryID int64) ([]string, error) {
	imgs, err := r.ListByEntry(ctx, entryID)
	if err != nil {
		return nil, err
	}
	names := make([]string, len(imgs))
	for i, img := range imgs {
		names[i] = img.Filename
	}
	return names, nil
}

// AssignToEntry links the images to an entry and marks coverID as the cover.
// Only images that are unassigned or already belong to this entry may be linked,
// so an entry can never take over another entry's pictures.
func (r *Repository) AssignToEntry(ctx context.Context, entryID int64, ids []int64, coverID int64) error {
	if len(ids) == 0 {
		return nil
	}

	ts := now()
	args := append([]any{entryID, ts}, toArgs(ids)...)
	args = append(args, entryID)
	res, err := r.db.ExecContext(ctx,
		"UPDATE images SET entry_id = ?, updated_at = ? WHERE id IN ("+placeholders(len(ids))+
			") AND (entry_id IS NULL OR entry_id = ?)",
		args...)
	if err != nil {
		return fmt.Errorf("assign images: %w", err)
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if int(n) != len(ids) {
		return fmt.Errorf("assign images: %d of %d images not found or belong to another entry", len(ids)-int(n), len(ids))
	}

	// Reset all covers first and set the new one afterwards. Doing it in one
	// statement could briefly create two covers and violate the unique index.
	if _, err := r.db.ExecContext(ctx,
		"UPDATE images SET is_cover = 0 WHERE entry_id = ? AND is_cover = 1", entryID); err != nil {
		return fmt.Errorf("reset cover: %w", err)
	}
	if _, err := r.db.ExecContext(ctx,
		"UPDATE images SET is_cover = 1 WHERE entry_id = ? AND id = ?", entryID, coverID); err != nil {
		return fmt.Errorf("set cover: %w", err)
	}
	return nil
}

// query runs a SELECT returning image rows.
func (r *Repository) query(ctx context.Context, q string, args ...any) ([]Image, error) {
	rows, err := r.db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("query images: %w", err)
	}
	defer rows.Close()

	imgs := []Image{}
	for rows.Next() {
		var img Image
		if err := rows.Scan(&img.ID, &img.Filename, &img.IsCover, &img.UpdatedAt); err != nil {
			return nil, err
		}
		img.URL = URLFor(img.Filename)
		imgs = append(imgs, img)
	}
	return imgs, rows.Err()
}

// deleteWhere deletes the matching rows and returns their file names.
// RETURNING (SQLite 3.35+) gives us the deleted paths in the same statement.
func (r *Repository) deleteWhere(ctx context.Context, where string, args ...any) ([]string, error) {
	rows, err := r.db.QueryContext(ctx, "DELETE FROM images WHERE "+where+" RETURNING path", args...)
	if err != nil {
		return nil, fmt.Errorf("delete images: %w", err)
	}
	defer rows.Close()

	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}

// placeholders returns "?, ?, ?" with n question marks for an IN (...) clause.
func placeholders(n int) string {
	if n == 0 {
		return "NULL" // IN (NULL) matches nothing
	}
	return strings.TrimSuffix(strings.Repeat("?, ", n), ", ")
}

// toArgs converts IDs to the []any that database/sql expects.
func toArgs(ids []int64) []any {
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	return args
}
