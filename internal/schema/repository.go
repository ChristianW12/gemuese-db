package schema

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"gemuese-db/internal/database"
)

// ErrNotFound is returned when no row with the given ID exists.
var ErrNotFound = errors.New("not found")

// ErrDuplicate is returned when the name is already taken.
var ErrDuplicate = errors.New("duplicate name")

// Repository contains the SQL for plant types, attributes and options.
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

// --- Plant types ---

// ListTypes returns all types sorted by name, each with entry count and attributes.
func (r *Repository) ListTypes(ctx context.Context) ([]PlantType, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT p.id, p.name, (SELECT COUNT(*) FROM entries WHERE plant_type_id = p.id)
FROM plant_types p
ORDER BY p.name COLLATE NOCASE`)
	if err != nil {
		return nil, fmt.Errorf("list plant types: %w", err)
	}
	defer rows.Close()

	// An empty slice (instead of nil) is serialized as [] instead of null for the frontend.
	types := []PlantType{}
	for rows.Next() {
		t := PlantType{Attributes: []Attribute{}}
		if err := rows.Scan(&t.ID, &t.Name, &t.EntryCount); err != nil {
			return nil, err
		}
		types = append(types, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	attrs, err := r.attributes(ctx, "")
	if err != nil {
		return nil, err
	}
	index := make(map[int64]int, len(types))
	for i, t := range types {
		index[t.ID] = i
	}
	for _, a := range attrs {
		if i, ok := index[a.PlantTypeID]; ok {
			types[i].Attributes = append(types[i].Attributes, a)
		}
	}
	return types, nil
}

// TypeName returns the name of a type or ErrNotFound.
func (r *Repository) TypeName(ctx context.Context, id int64) (string, error) {
	var name string
	err := r.db.QueryRowContext(ctx, "SELECT name FROM plant_types WHERE id = ?", id).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return name, err
}

// CreateType inserts a new type.
func (r *Repository) CreateType(ctx context.Context, name string) (PlantType, error) {
	res, err := r.db.ExecContext(ctx, "INSERT INTO plant_types (name) VALUES (?)", name)
	if err != nil {
		return PlantType{}, mapConstraintError(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return PlantType{}, err
	}
	return PlantType{ID: id, Name: name, Attributes: []Attribute{}}, nil
}

// RenameType changes the name of a type.
func (r *Repository) RenameType(ctx context.Context, id int64, name string) error {
	res, err := r.db.ExecContext(ctx, "UPDATE plant_types SET name = ? WHERE id = ?", name, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// DeleteType removes a type with all its attributes (ON DELETE CASCADE).
// The database rejects this while entries use the type (ON DELETE RESTRICT).
func (r *Repository) DeleteType(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM plant_types WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete plant type: %w", err)
	}
	return requireOneRow(res)
}

// EntryCount returns how many entries have the type.
func (r *Repository) EntryCount(ctx context.Context, typeID int64) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM entries WHERE plant_type_id = ?", typeID).Scan(&n)
	return n, err
}

// --- Attributes ---

// Attributes returns the attributes of one type in sort order, including options.
func (r *Repository) Attributes(ctx context.Context, typeID int64) ([]Attribute, error) {
	return r.attributes(ctx, "WHERE a.plant_type_id = ?", typeID)
}

// attributes loads attributes and their options. where is a fixed SQL
// condition on the alias a (never user input); args are its parameters.
func (r *Repository) attributes(ctx context.Context, where string, args ...any) ([]Attribute, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT a.id, a.plant_type_id, a.name, a.field_type, a.sort_order,
       (SELECT COUNT(*) FROM entry_attribute_values WHERE attribute_id = a.id)
FROM attribute_definitions a `+where+`
ORDER BY a.plant_type_id, a.sort_order, a.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list attributes: %w", err)
	}
	defer rows.Close()

	attrs := []Attribute{}
	index := map[int64]int{}
	for rows.Next() {
		a := Attribute{Options: []Option{}}
		if err := rows.Scan(&a.ID, &a.PlantTypeID, &a.Name, &a.FieldType, &a.SortOrder, &a.FilledCount); err != nil {
			return nil, err
		}
		index[a.ID] = len(attrs)
		attrs = append(attrs, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	optRows, err := r.db.QueryContext(ctx, `
SELECT o.id, o.attribute_id, o.name,
       (SELECT COUNT(*) FROM entry_attribute_values WHERE option_id = o.id)
FROM attribute_options o
JOIN attribute_definitions a ON a.id = o.attribute_id `+where+`
ORDER BY o.name COLLATE NOCASE`, args...)
	if err != nil {
		return nil, fmt.Errorf("list options: %w", err)
	}
	defer optRows.Close()
	for optRows.Next() {
		var o Option
		if err := optRows.Scan(&o.ID, &o.AttributeID, &o.Name, &o.UsageCount); err != nil {
			return nil, err
		}
		if i, ok := index[o.AttributeID]; ok {
			attrs[i].Options = append(attrs[i].Options, o)
		}
	}
	return attrs, optRows.Err()
}

// AttributeFieldType returns the field type of an attribute or ErrNotFound.
func (r *Repository) AttributeFieldType(ctx context.Context, id int64) (FieldType, error) {
	var ft FieldType
	err := r.db.QueryRowContext(ctx, "SELECT field_type FROM attribute_definitions WHERE id = ?", id).Scan(&ft)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	return ft, err
}

// CreateAttribute appends a new attribute at the end of the type's sort order.
// Existing entries get no value rows, so the new attribute is empty for them.
func (r *Repository) CreateAttribute(ctx context.Context, typeID int64, name string, ft FieldType) (Attribute, error) {
	a := Attribute{PlantTypeID: typeID, Name: name, FieldType: ft, Options: []Option{}}
	err := r.db.QueryRowContext(ctx, `
INSERT INTO attribute_definitions (plant_type_id, name, field_type, sort_order)
VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM attribute_definitions WHERE plant_type_id = ?))
RETURNING id, sort_order`, typeID, name, ft, typeID).Scan(&a.ID, &a.SortOrder)
	if err != nil {
		return Attribute{}, mapConstraintError(err)
	}
	return a, nil
}

// RenameAttribute changes the name of an attribute.
func (r *Repository) RenameAttribute(ctx context.Context, id int64, name string) error {
	res, err := r.db.ExecContext(ctx, "UPDATE attribute_definitions SET name = ? WHERE id = ?", name, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// SetSortOrder sets the position of an attribute that belongs to typeID.
func (r *Repository) SetSortOrder(ctx context.Context, typeID, id int64, order int) error {
	res, err := r.db.ExecContext(ctx,
		"UPDATE attribute_definitions SET sort_order = ? WHERE id = ? AND plant_type_id = ?", order, id, typeID)
	if err != nil {
		return fmt.Errorf("set sort order: %w", err)
	}
	return requireOneRow(res)
}

// DeleteAttribute removes an attribute. Its options and all stored values
// are removed by ON DELETE CASCADE.
func (r *Repository) DeleteAttribute(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM attribute_definitions WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete attribute: %w", err)
	}
	return requireOneRow(res)
}

// --- Options ---

// CreateOption adds a selectable value to an attribute.
func (r *Repository) CreateOption(ctx context.Context, attributeID int64, name string) (Option, error) {
	res, err := r.db.ExecContext(ctx, "INSERT INTO attribute_options (attribute_id, name) VALUES (?, ?)", attributeID, name)
	if err != nil {
		return Option{}, mapConstraintError(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return Option{}, err
	}
	return Option{ID: id, AttributeID: attributeID, Name: name}, nil
}

// RenameOption changes the name of an option. Entries reference the option
// by id, so they show the new name immediately.
func (r *Repository) RenameOption(ctx context.Context, id int64, name string) error {
	res, err := r.db.ExecContext(ctx, "UPDATE attribute_options SET name = ? WHERE id = ?", name, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// DeleteOption removes an option. The database rejects this while entries use it.
func (r *Repository) DeleteOption(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM attribute_options WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete option: %w", err)
	}
	return requireOneRow(res)
}

// OptionUsage returns how many entries use the option.
func (r *Repository) OptionUsage(ctx context.Context, id int64) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM entry_attribute_values WHERE option_id = ?", id).Scan(&n)
	return n, err
}

// mapConstraintError turns SQLite constraint errors into ErrDuplicate
// (UNIQUE) and ErrNotFound (the referenced parent row does not exist).
func mapConstraintError(err error) error {
	msg := err.Error()
	switch {
	case strings.Contains(msg, "UNIQUE constraint failed"):
		return ErrDuplicate
	case strings.Contains(msg, "FOREIGN KEY constraint failed"):
		return ErrNotFound
	}
	return err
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
