package entry

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"gemuese-db/internal/catalog"
	"gemuese-db/internal/database"
	"gemuese-db/internal/image"
)

// ErrNotFound is returned when no entry with the given ID exists.
var ErrNotFound = errors.New("entry not found")

// Repository contains the SQL for the entries table.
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

// selectSummary loads entries together with the names of their lookup values
// (LEFT JOIN, because they are optional) plus cover image and image count.
const selectSummary = `
SELECT e.id, e.name, e.updated_at,
       v.id, v.name,
       g.id, g.name,
       c.id, c.name,
       (SELECT path FROM images WHERE entry_id = e.id AND is_cover = 1),
       (SELECT COUNT(*) FROM images WHERE entry_id = e.id)
FROM entries e
LEFT JOIN varieties v ON v.id = e.variety_id
LEFT JOIN genera    g ON g.id = e.genus_id
LEFT JOIN colors    c ON c.id = e.color_id`

// List returns all entries, sorted by name.
func (r *Repository) List(ctx context.Context) ([]Summary, error) {
	rows, err := r.db.QueryContext(ctx, selectSummary+" ORDER BY e.name COLLATE NOCASE, e.id")
	if err != nil {
		return nil, fmt.Errorf("list entries: %w", err)
	}
	defer rows.Close()

	list := []Summary{}
	for rows.Next() {
		var s Summary
		var v, g, c nullItem
		var cover sql.NullString
		err := rows.Scan(&s.ID, &s.Name, &s.UpdatedAt,
			&v.id, &v.name, &g.id, &g.name, &c.id, &c.name,
			&cover, &s.ImageCount)
		if err != nil {
			return nil, err
		}
		s.Variety, s.Genus, s.Color = v.item(), g.item(), c.item()
		if cover.Valid {
			s.CoverURL = image.URLFor(cover.String)
		}
		list = append(list, s)
	}
	return list, rows.Err()
}

// Get returns a single entry without its images (the service adds them).
func (r *Repository) Get(ctx context.Context, id int64) (Entry, error) {
	var e Entry
	var v, g, c nullItem
	err := r.db.QueryRowContext(ctx, `
SELECT e.id, e.name, e.description, e.created_at, e.updated_at,
       v.id, v.name, g.id, g.name, c.id, c.name
FROM entries e
LEFT JOIN varieties v ON v.id = e.variety_id
LEFT JOIN genera    g ON g.id = e.genus_id
LEFT JOIN colors    c ON c.id = e.color_id
WHERE e.id = ?`, id).Scan(
		&e.ID, &e.Name, &e.Description, &e.CreatedAt, &e.UpdatedAt,
		&v.id, &v.name, &g.id, &g.name, &c.id, &c.name)
	if errors.Is(err, sql.ErrNoRows) {
		return Entry{}, ErrNotFound
	}
	if err != nil {
		return Entry{}, fmt.Errorf("get entry: %w", err)
	}
	e.Variety, e.Genus, e.Color = v.item(), g.item(), c.item()
	return e, nil
}

// Insert creates a new entry and returns its ID.
func (r *Repository) Insert(ctx context.Context, in Input, ts string) (int64, error) {
	res, err := r.db.ExecContext(ctx, `
INSERT INTO entries (name, description, variety_id, genus_id, color_id, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?)`,
		in.Name, in.Description, in.VarietyID, in.GenusID, in.ColorID, ts, ts)
	if err != nil {
		return 0, fmt.Errorf("insert entry: %w", err)
	}
	return res.LastInsertId()
}

// Update overwrites the fields of an existing entry.
func (r *Repository) Update(ctx context.Context, id int64, in Input, ts string) error {
	res, err := r.db.ExecContext(ctx, `
UPDATE entries
SET name = ?, description = ?, variety_id = ?, genus_id = ?, color_id = ?, updated_at = ?
WHERE id = ?`,
		in.Name, in.Description, in.VarietyID, in.GenusID, in.ColorID, ts, id)
	if err != nil {
		return fmt.Errorf("update entry: %w", err)
	}
	return requireOneRow(res)
}

// Delete removes an entry. Its image rows are removed by ON DELETE CASCADE.
func (r *Repository) Delete(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM entries WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete entry: %w", err)
	}
	return requireOneRow(res)
}

// nullItem scans the two columns of an optional LEFT JOIN.
type nullItem struct {
	id   sql.NullInt64
	name sql.NullString
}

// item returns nil when the join found nothing.
func (n nullItem) item() *catalog.Item {
	if !n.id.Valid {
		return nil
	}
	return &catalog.Item{ID: n.id.Int64, Name: n.name.String}
}

// requireOneRow returns ErrNotFound when an UPDATE or DELETE matched no row.
func requireOneRow(res sql.Result) error {
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
