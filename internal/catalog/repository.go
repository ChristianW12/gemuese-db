package catalog

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"gemuese-db/internal/database"
)

// ErrNotFound is returned when no item with the given ID exists.
var ErrNotFound = errors.New("not found")

// ErrDuplicate is returned when an item with the same name already exists.
var ErrDuplicate = errors.New("duplicate name")

// Repository contains the SQL for the three lookup tables.
type Repository struct {
	db database.DBTX
}

// NewRepository creates a repository working on db.
func NewRepository(db database.DBTX) *Repository {
	return &Repository{db: db}
}

// table maps a Kind to its table and the matching column in entries.
// This switch is a whitelist: table names are never built from user input,
// so SQL injection through the kind parameter is impossible.
func table(kind Kind) (tableName, entryColumn string, err error) {
	switch kind {
	case KindVariety:
		return "varieties", "variety_id", nil
	case KindGenus:
		return "genera", "genus_id", nil
	case KindColor:
		return "colors", "color_id", nil
	default:
		return "", "", fmt.Errorf("unknown catalog kind %q", kind)
	}
}

// List returns all items of a kind, sorted alphabetically.
func (r *Repository) List(ctx context.Context, kind Kind) ([]Item, error) {
	t, _, err := table(kind)
	if err != nil {
		return nil, err
	}

	rows, err := r.db.QueryContext(ctx, "SELECT id, name FROM "+t+" ORDER BY name COLLATE NOCASE")
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", t, err)
	}
	defer rows.Close()

	// An empty slice (instead of nil) is serialized as [] instead of null for the frontend.
	items := []Item{}
	for rows.Next() {
		var it Item
		if err := rows.Scan(&it.ID, &it.Name); err != nil {
			return nil, err
		}
		items = append(items, it)
	}
	return items, rows.Err()
}

// Create inserts a new item and returns it with its new ID.
func (r *Repository) Create(ctx context.Context, kind Kind, name string) (Item, error) {
	t, _, err := table(kind)
	if err != nil {
		return Item{}, err
	}

	res, err := r.db.ExecContext(ctx, "INSERT INTO "+t+" (name) VALUES (?)", name)
	if err != nil {
		return Item{}, mapConstraintError(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Item{}, err
	}
	return Item{ID: id, Name: name}, nil
}

// Rename changes the name of an existing item.
func (r *Repository) Rename(ctx context.Context, kind Kind, id int64, name string) error {
	t, _, err := table(kind)
	if err != nil {
		return err
	}

	res, err := r.db.ExecContext(ctx, "UPDATE "+t+" SET name = ? WHERE id = ?", name, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// Delete removes an item. The database rejects this while entries still use it
// (ON DELETE RESTRICT); the service checks UsageCount first for a clear message.
func (r *Repository) Delete(ctx context.Context, kind Kind, id int64) error {
	t, _, err := table(kind)
	if err != nil {
		return err
	}

	res, err := r.db.ExecContext(ctx, "DELETE FROM "+t+" WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete from %s: %w", t, err)
	}
	return requireOneRow(res)
}

// UsageCount returns how many entries reference the item.
func (r *Repository) UsageCount(ctx context.Context, kind Kind, id int64) (int, error) {
	_, col, err := table(kind)
	if err != nil {
		return 0, err
	}

	var n int
	err = r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM entries WHERE "+col+" = ?", id).Scan(&n)
	return n, err
}

// mapConstraintError turns SQLite's UNIQUE violation into ErrDuplicate.
// The driver reports it as an error message containing "UNIQUE constraint failed".
func mapConstraintError(err error) error {
	if strings.Contains(err.Error(), "UNIQUE constraint failed") {
		return ErrDuplicate
	}
	return err
}

// requireOneRow returns ErrNotFound when an UPDATE or DELETE matched no row.
type rowsAffecter interface{ RowsAffected() (int64, error) }

func requireOneRow(res rowsAffecter) error {
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
