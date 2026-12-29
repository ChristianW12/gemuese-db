package entry

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"gemuese-db/internal/database"
	"gemuese-db/internal/image"
)

// ErrNotFound is returned when no entry with the given ID exists.
var ErrNotFound = errors.New("entry not found")

// Repository contains the SQL for entries and their attribute values.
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

// List returns all entries sorted by name, each with its filled attributes.
func (r *Repository) List(ctx context.Context) ([]Summary, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT e.id, e.name, e.number, e.updated_at, e.available, p.id, p.name,
       (SELECT path FROM images WHERE entry_id = e.id AND is_cover = 1),
       (SELECT COUNT(*) FROM images WHERE entry_id = e.id)
FROM entries e
JOIN plant_types p ON p.id = e.plant_type_id
ORDER BY e.name COLLATE NOCASE, e.id`)
	if err != nil {
		return nil, fmt.Errorf("list entries: %w", err)
	}
	defer rows.Close()

	list := []Summary{}
	for rows.Next() {
		s := Summary{Attributes: []AttributeValue{}}
		var cover sql.NullString
		err := rows.Scan(&s.ID, &s.Name, &s.Number, &s.UpdatedAt, &s.Available, &s.PlantType.ID, &s.PlantType.Name, &cover, &s.ImageCount)
		if err != nil {
			return nil, err
		}
		if cover.Valid {
			s.CoverURL = image.URLFor(cover.String)
		}
		list = append(list, s)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	values, err := r.filledValues(ctx, 0)
	if err != nil {
		return nil, err
	}
	for i := range list {
		list[i].Attributes = append(list[i].Attributes, values[list[i].ID]...)
	}
	return list, nil
}

// ListByType returns all entries of one type sorted by name, with their
// description and filled attributes.
func (r *Repository) ListByType(ctx context.Context, typeID int64) ([]Row, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT id, name, number, description, available
FROM entries
WHERE plant_type_id = ?
ORDER BY name COLLATE NOCASE, id`, typeID)
	if err != nil {
		return nil, fmt.Errorf("list entries by type: %w", err)
	}
	defer rows.Close()

	list := []Row{}
	for rows.Next() {
		row := Row{Attributes: []AttributeValue{}}
		if err := rows.Scan(&row.ID, &row.Name, &row.Number, &row.Description, &row.Available); err != nil {
			return nil, err
		}
		list = append(list, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	values, err := r.filledValues(ctx, typeID)
	if err != nil {
		return nil, err
	}
	for i := range list {
		list[i].Attributes = append(list[i].Attributes, values[list[i].ID]...)
	}
	return list, nil
}

// filledValues returns the filled attributes of many entries in one query, by
// entry id and in sort order. typeID limits them to one type, 0 means all.
func (r *Repository) filledValues(ctx context.Context, typeID int64) (map[int64][]AttributeValue, error) {
	// The join on plant_type_id skips values that would belong to another type
	// than the entry's current one.
	rows, err := r.db.QueryContext(ctx, `
SELECT v.entry_id, a.id, a.name, a.field_type, COALESCE(o.name, v.value), v.option_id
FROM entry_attribute_values v
JOIN entries e ON e.id = v.entry_id
JOIN attribute_definitions a ON a.id = v.attribute_id AND a.plant_type_id = e.plant_type_id
LEFT JOIN attribute_options o ON o.id = v.option_id
WHERE ?1 = 0 OR e.plant_type_id = ?1
ORDER BY v.entry_id, a.sort_order, a.id`, typeID)
	if err != nil {
		return nil, fmt.Errorf("list attribute values: %w", err)
	}
	defer rows.Close()

	values := map[int64][]AttributeValue{}
	for rows.Next() {
		var entryID int64
		var v AttributeValue
		var opt sql.NullInt64
		if err := rows.Scan(&entryID, &v.AttributeID, &v.Name, &v.FieldType, &v.Value, &opt); err != nil {
			return nil, err
		}
		v.OptionID = nullInt(opt)
		values[entryID] = append(values[entryID], v)
	}
	return values, rows.Err()
}

// Get returns a single entry with all attributes of its type, without images
// (the service adds them).
func (r *Repository) Get(ctx context.Context, id int64) (Entry, error) {
	e := Entry{Attributes: []AttributeValue{}}
	err := r.db.QueryRowContext(ctx, `
SELECT e.id, e.name, e.number, e.description, e.created_at, e.updated_at, e.available, p.id, p.name
FROM entries e
JOIN plant_types p ON p.id = e.plant_type_id
WHERE e.id = ?`, id).Scan(
		&e.ID, &e.Name, &e.Number, &e.Description, &e.CreatedAt, &e.UpdatedAt, &e.Available, &e.PlantType.ID, &e.PlantType.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return Entry{}, ErrNotFound
	}
	if err != nil {
		return Entry{}, fmt.Errorf("get entry: %w", err)
	}

	// Every attribute of the type, with the entry's value or empty (LEFT JOIN).
	rows, err := r.db.QueryContext(ctx, `
SELECT a.id, a.name, a.field_type, COALESCE(o.name, v.value, ''), v.option_id
FROM attribute_definitions a
LEFT JOIN entry_attribute_values v ON v.attribute_id = a.id AND v.entry_id = ?
LEFT JOIN attribute_options o ON o.id = v.option_id
WHERE a.plant_type_id = ?
ORDER BY a.sort_order, a.id`, id, e.PlantType.ID)
	if err != nil {
		return Entry{}, fmt.Errorf("get attribute values: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var v AttributeValue
		var opt sql.NullInt64
		if err := rows.Scan(&v.AttributeID, &v.Name, &v.FieldType, &v.Value, &opt); err != nil {
			return Entry{}, err
		}
		v.OptionID = nullInt(opt)
		e.Attributes = append(e.Attributes, v)
	}
	return e, rows.Err()
}

// IDsByName returns the IDs of all entries with the given name (case-insensitive).
// Names are not unique, so several entries may match.
func (r *Repository) IDsByName(ctx context.Context, name string) ([]int64, error) {
	rows, err := r.db.QueryContext(ctx, "SELECT id FROM entries WHERE name = ? COLLATE NOCASE ORDER BY id", name)
	if err != nil {
		return nil, fmt.Errorf("find entries by name: %w", err)
	}
	defer rows.Close()

	ids := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// IDsByNumber returns the IDs of all entries with the given number (case-insensitive).
func (r *Repository) IDsByNumber(ctx context.Context, number string) ([]int64, error) {
	rows, err := r.db.QueryContext(ctx, "SELECT id FROM entries WHERE number = ? COLLATE NOCASE ORDER BY id", number)
	if err != nil {
		return nil, fmt.Errorf("find entries by number: %w", err)
	}
	defer rows.Close()

	ids := []int64{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// Basics are the fields the importer compares before it changes an entry.
type Basics struct {
	PlantTypeID int64
	Number      string
	Description string
}

// Basics returns the type, number and description of an entry or ErrNotFound.
func (r *Repository) Basics(ctx context.Context, id int64) (Basics, error) {
	var b Basics
	err := r.db.QueryRowContext(ctx, "SELECT plant_type_id, number, description FROM entries WHERE id = ?", id).
		Scan(&b.PlantTypeID, &b.Number, &b.Description)
	if errors.Is(err, sql.ErrNoRows) {
		return Basics{}, ErrNotFound
	}
	return b, err
}

// UpdateTexts changes only the number and the description of an entry.
func (r *Repository) UpdateTexts(ctx context.Context, id int64, number, description, ts string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE entries SET number = ?, description = ?, updated_at = ? WHERE id = ?", number, description, ts, id)
	if err != nil {
		return fmt.Errorf("update entry texts: %w", err)
	}
	return nil
}

// Insert creates a new entry and returns its ID.
func (r *Repository) Insert(ctx context.Context, in Input, ts string) (int64, error) {
	res, err := r.db.ExecContext(ctx, `
INSERT INTO entries (name, number, description, plant_type_id, available, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?)`,
		in.Name, in.Number, in.Description, in.PlantTypeID, in.Available, ts, ts)
	if err != nil {
		return 0, fmt.Errorf("insert entry: %w", err)
	}
	return res.LastInsertId()
}

// Update overwrites the fields of an existing entry.
func (r *Repository) Update(ctx context.Context, id int64, in Input, ts string) error {
	res, err := r.db.ExecContext(ctx, `
UPDATE entries
SET name = ?, number = ?, description = ?, plant_type_id = ?, available = ?, updated_at = ?
WHERE id = ?`,
		in.Name, in.Number, in.Description, in.PlantTypeID, in.Available, ts, id)
	if err != nil {
		return fmt.Errorf("update entry: %w", err)
	}
	return requireOneRow(res)
}

// ReplaceValues deletes all attribute values of the entry and stores the given
// ones. This also removes values of the old type when the type changed.
// values must be validated and contain only filled fields.
func (r *Repository) ReplaceValues(ctx context.Context, entryID int64, values []ValueInput) error {
	if _, err := r.db.ExecContext(ctx, "DELETE FROM entry_attribute_values WHERE entry_id = ?", entryID); err != nil {
		return fmt.Errorf("delete attribute values: %w", err)
	}
	for _, v := range values {
		_, err := r.db.ExecContext(ctx, `
INSERT INTO entry_attribute_values (entry_id, attribute_id, value, option_id) VALUES (?, ?, ?, ?)`,
			entryID, v.AttributeID, v.Value, v.OptionID)
		if err != nil {
			return fmt.Errorf("insert attribute value: %w", err)
		}
	}
	return nil
}

// UpsertValues sets the given attribute values for an entry, leaving all other
// values untouched. It is used by the CSV importer to merge values into existing
// entries. values must be validated and contain only filled fields.
func (r *Repository) UpsertValues(ctx context.Context, entryID int64, values []ValueInput) error {
	for _, v := range values {
		if _, err := r.db.ExecContext(ctx, `
INSERT INTO entry_attribute_values (entry_id, attribute_id, value, option_id)
VALUES (?, ?, ?, ?)
ON CONFLICT (entry_id, attribute_id)
DO UPDATE SET value = excluded.value, option_id = excluded.option_id`,
			entryID, v.AttributeID, v.Value, v.OptionID); err != nil {
			return fmt.Errorf("upsert attribute value: %w", err)
		}
	}
	return nil
}

// Delete removes an entry. Its images and attribute values are removed by ON DELETE CASCADE.
func (r *Repository) Delete(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM entries WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete entry: %w", err)
	}
	return requireOneRow(res)
}

// nullInt turns a nullable column into a pointer (nil = NULL).
func nullInt(n sql.NullInt64) *int64 {
	if !n.Valid {
		return nil
	}
	return &n.Int64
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
