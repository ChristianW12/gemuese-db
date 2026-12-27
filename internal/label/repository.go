package label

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

// Repository contains the SQL for sheet formats and label templates.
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

// --- Sheet formats ---

// Formats returns all sheet formats sorted by name.
func (r *Repository) Formats(ctx context.Context) ([]SheetFormat, error) {
	return r.formats(ctx, "")
}

// Format returns one sheet format or ErrNotFound.
func (r *Repository) Format(ctx context.Context, id int64) (SheetFormat, error) {
	list, err := r.formats(ctx, "WHERE f.id = ?", id)
	if err != nil {
		return SheetFormat{}, err
	}
	if len(list) == 0 {
		return SheetFormat{}, ErrNotFound
	}
	return list[0], nil
}

// formats loads sheet formats. where is a fixed SQL condition on the alias f
// (never user input); args are its parameters.
func (r *Repository) formats(ctx context.Context, where string, args ...any) ([]SheetFormat, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT f.id, f.name, f.label_width_mm, f.label_height_mm,
       f.margin_top_mm, f.margin_left_mm, f.margin_right_mm, f.margin_bottom_mm,
       f.gap_x_mm, f.gap_y_mm, f.cut_marks,
       (SELECT COUNT(*) FROM label_templates WHERE sheet_format_id = f.id)
FROM sheet_formats f `+where+`
ORDER BY f.name COLLATE NOCASE, f.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list sheet formats: %w", err)
	}
	defer rows.Close()

	// An empty slice (instead of nil) is serialized as [] instead of null for the frontend.
	list := []SheetFormat{}
	for rows.Next() {
		var f SheetFormat
		err := rows.Scan(&f.ID, &f.Name, &f.LabelWidth, &f.LabelHeight,
			&f.MarginTop, &f.MarginLeft, &f.MarginRight, &f.MarginBottom,
			&f.GapX, &f.GapY, &f.CutMarks, &f.TemplateCount)
		if err != nil {
			return nil, err
		}
		list = append(list, f)
	}
	return list, rows.Err()
}

// InsertFormat creates a sheet format and returns its ID.
func (r *Repository) InsertFormat(ctx context.Context, in SheetFormatInput) (int64, error) {
	res, err := r.db.ExecContext(ctx, `
INSERT INTO sheet_formats
  (name, label_width_mm, label_height_mm, margin_top_mm, margin_left_mm, margin_right_mm, margin_bottom_mm, gap_x_mm, gap_y_mm, cut_marks)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		in.Name, in.LabelWidth, in.LabelHeight, in.MarginTop, in.MarginLeft, in.MarginRight, in.MarginBottom, in.GapX, in.GapY, in.CutMarks)
	if err != nil {
		return 0, mapConstraintError(err)
	}
	return res.LastInsertId()
}

// UpdateFormat overwrites a sheet format.
func (r *Repository) UpdateFormat(ctx context.Context, id int64, in SheetFormatInput) error {
	res, err := r.db.ExecContext(ctx, `
UPDATE sheet_formats
SET name = ?, label_width_mm = ?, label_height_mm = ?,
    margin_top_mm = ?, margin_left_mm = ?, margin_right_mm = ?, margin_bottom_mm = ?,
    gap_x_mm = ?, gap_y_mm = ?, cut_marks = ?
WHERE id = ?`,
		in.Name, in.LabelWidth, in.LabelHeight, in.MarginTop, in.MarginLeft, in.MarginRight, in.MarginBottom, in.GapX, in.GapY, in.CutMarks, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// DeleteFormat removes a sheet format. The database rejects this while
// templates use it (ON DELETE RESTRICT).
func (r *Repository) DeleteFormat(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM sheet_formats WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete sheet format: %w", err)
	}
	return requireOneRow(res)
}

// WidestPadding returns the template with the largest inner margin among those
// using the format. ok is false when no template uses it.
func (r *Repository) WidestPadding(ctx context.Context, formatID int64) (name string, padding float64, ok bool, err error) {
	err = r.db.QueryRowContext(ctx, `
SELECT name, padding_mm FROM label_templates WHERE sheet_format_id = ? ORDER BY padding_mm DESC LIMIT 1`, formatID).Scan(&name, &padding)
	if errors.Is(err, sql.ErrNoRows) {
		return "", 0, false, nil
	}
	return name, padding, err == nil, err
}

// --- Templates ---

// Templates returns all templates sorted by name with types, fields and defaults.
// It runs several queries, so call it inside a transaction to get a consistent
// state. Rows of templates that are not in the list are skipped.
func (r *Repository) Templates(ctx context.Context) ([]Template, error) {
	rows, err := r.db.QueryContext(ctx, `
SELECT id, name, sheet_format_id, applies_to_all, padding_mm,
       image_position, image_size_mm, image_hide_if_missing,
       small_image_count, small_image_size_mm, created_at, updated_at
FROM label_templates
ORDER BY name COLLATE NOCASE, id`)
	if err != nil {
		return nil, fmt.Errorf("list label templates: %w", err)
	}
	defer rows.Close()

	list := []Template{}
	index := map[int64]int{}
	for rows.Next() {
		t := Template{PlantTypeIDs: []int64{}, Fields: []Field{}, DefaultForTypeIDs: []int64{}}
		err := rows.Scan(&t.ID, &t.Name, &t.SheetFormatID, &t.AppliesToAll, &t.Padding,
			&t.Image.Position, &t.Image.Size, &t.Image.HideIfMissing,
			&t.Image.SmallCount, &t.Image.SmallSize, &t.CreatedAt, &t.UpdatedAt)
		if err != nil {
			return nil, err
		}
		index[t.ID] = len(list)
		list = append(list, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Assigned types, sorted like the types are shown everywhere else.
	err = r.eachPair(ctx, `
SELECT t.template_id, t.plant_type_id
FROM label_template_types t JOIN plant_types p ON p.id = t.plant_type_id
ORDER BY p.name COLLATE NOCASE`, func(templateID, typeID int64) {
		if i, ok := index[templateID]; ok {
			list[i].PlantTypeIDs = append(list[i].PlantTypeIDs, typeID)
		}
	})
	if err != nil {
		return nil, fmt.Errorf("list template types: %w", err)
	}

	err = r.eachPair(ctx, `
SELECT default_label_template_id, id FROM plant_types
WHERE default_label_template_id IS NOT NULL
ORDER BY name COLLATE NOCASE`, func(templateID, typeID int64) {
		if i, ok := index[templateID]; ok {
			list[i].DefaultForTypeIDs = append(list[i].DefaultForTypeIDs, typeID)
		}
	})
	if err != nil {
		return nil, fmt.Errorf("list default templates: %w", err)
	}

	// Linked columns per field, collected first and attached while reading the fields.
	links := map[int64][]int64{}
	err = r.eachPair(ctx, `
SELECT field_id, attribute_id FROM label_field_attributes ORDER BY field_id, attribute_id`, func(fieldID, attributeID int64) {
		links[fieldID] = append(links[fieldID], attributeID)
	})
	if err != nil {
		return nil, fmt.Errorf("list field attributes: %w", err)
	}

	fieldRows, err := r.db.QueryContext(ctx, `
SELECT template_id, id, kind, text, show_label, hide_if_missing, font_size_pt, bold, align, max_lines
FROM label_template_fields
ORDER BY template_id, sort_order, id`)
	if err != nil {
		return nil, fmt.Errorf("list template fields: %w", err)
	}
	defer fieldRows.Close()
	for fieldRows.Next() {
		var templateID int64
		f := Field{}
		err := fieldRows.Scan(&templateID, &f.ID, &f.Kind, &f.Text, &f.ShowLabel, &f.HideIfMissing, &f.FontSize, &f.Bold, &f.Align, &f.MaxLines)
		if err != nil {
			return nil, err
		}
		if f.AttributeIDs = links[f.ID]; f.AttributeIDs == nil {
			f.AttributeIDs = []int64{}
		}
		if i, ok := index[templateID]; ok {
			list[i].Fields = append(list[i].Fields, f)
		}
	}
	return list, fieldRows.Err()
}

// eachPair runs a query with two ID columns and calls fn for every row.
func (r *Repository) eachPair(ctx context.Context, query string, fn func(a, b int64)) error {
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var a, b int64
		if err := rows.Scan(&a, &b); err != nil {
			return err
		}
		fn(a, b)
	}
	return rows.Err()
}

// Template returns one template or ErrNotFound. There are only a few templates,
// so it reuses the list instead of a second set of queries.
func (r *Repository) Template(ctx context.Context, id int64) (Template, error) {
	list, err := r.Templates(ctx)
	if err != nil {
		return Template{}, err
	}
	for _, t := range list {
		if t.ID == id {
			return t, nil
		}
	}
	return Template{}, ErrNotFound
}

// TemplateNameExists reports whether a template uses the name, ignoring case.
func (r *Repository) TemplateNameExists(ctx context.Context, name string) (bool, error) {
	var exists bool
	err := r.db.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM label_templates WHERE name = ?)", name).Scan(&exists)
	return exists, err
}

// InsertTemplate creates a template without types and fields and returns its ID.
func (r *Repository) InsertTemplate(ctx context.Context, in TemplateInput, ts string) (int64, error) {
	res, err := r.db.ExecContext(ctx, `
INSERT INTO label_templates
  (name, sheet_format_id, applies_to_all, padding_mm, image_position, image_size_mm, image_hide_if_missing,
   small_image_count, small_image_size_mm, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		in.Name, in.SheetFormatID, in.AppliesToAll, in.Padding, in.Image.Position, in.Image.Size, in.Image.HideIfMissing,
		in.Image.SmallCount, in.Image.SmallSize, ts, ts)
	if err != nil {
		return 0, mapConstraintError(err)
	}
	return res.LastInsertId()
}

// UpdateTemplate overwrites the base data of a template.
func (r *Repository) UpdateTemplate(ctx context.Context, id int64, in TemplateInput, ts string) error {
	res, err := r.db.ExecContext(ctx, `
UPDATE label_templates
SET name = ?, sheet_format_id = ?, applies_to_all = ?, padding_mm = ?,
    image_position = ?, image_size_mm = ?, image_hide_if_missing = ?,
    small_image_count = ?, small_image_size_mm = ?, updated_at = ?
WHERE id = ?`,
		in.Name, in.SheetFormatID, in.AppliesToAll, in.Padding, in.Image.Position, in.Image.Size, in.Image.HideIfMissing,
		in.Image.SmallCount, in.Image.SmallSize, ts, id)
	if err != nil {
		return mapConstraintError(err)
	}
	return requireOneRow(res)
}

// ReplaceContent deletes the types and fields of a template and stores the
// given ones. The order of in.Fields becomes the order on the label.
func (r *Repository) ReplaceContent(ctx context.Context, id int64, in TemplateInput) error {
	if _, err := r.db.ExecContext(ctx, "DELETE FROM label_template_types WHERE template_id = ?", id); err != nil {
		return fmt.Errorf("delete template types: %w", err)
	}
	// The links to columns are removed with the fields (ON DELETE CASCADE).
	if _, err := r.db.ExecContext(ctx, "DELETE FROM label_template_fields WHERE template_id = ?", id); err != nil {
		return fmt.Errorf("delete template fields: %w", err)
	}

	for _, typeID := range in.PlantTypeIDs {
		_, err := r.db.ExecContext(ctx, "INSERT INTO label_template_types (template_id, plant_type_id) VALUES (?, ?)", id, typeID)
		if err != nil {
			return fmt.Errorf("insert template type: %w", err)
		}
	}
	for i, f := range in.Fields {
		res, err := r.db.ExecContext(ctx, `
INSERT INTO label_template_fields
  (template_id, sort_order, kind, text, show_label, hide_if_missing, font_size_pt, bold, align, max_lines)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id, i+1, f.Kind, f.Text, f.ShowLabel, f.HideIfMissing, f.FontSize, f.Bold, f.Align, f.MaxLines)
		if err != nil {
			return fmt.Errorf("insert template field: %w", err)
		}
		fieldID, err := res.LastInsertId()
		if err != nil {
			return err
		}
		for _, attributeID := range f.AttributeIDs {
			_, err := r.db.ExecContext(ctx, "INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (?, ?)", fieldID, attributeID)
			if err != nil {
				return fmt.Errorf("insert field attribute: %w", err)
			}
		}
	}
	return nil
}

// DeleteTemplate removes a template. Its types and fields are removed by
// ON DELETE CASCADE, defaults pointing to it become empty.
func (r *Repository) DeleteTemplate(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM label_templates WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete label template: %w", err)
	}
	return requireOneRow(res)
}

// SetDefault sets the default template of a type; nil clears it.
func (r *Repository) SetDefault(ctx context.Context, plantTypeID int64, templateID *int64) error {
	res, err := r.db.ExecContext(ctx, "UPDATE plant_types SET default_label_template_id = ? WHERE id = ?", templateID, plantTypeID)
	if err != nil {
		return fmt.Errorf("set default template: %w", err)
	}
	return requireOneRow(res)
}

// ClearInvalidDefaults empties the default of all types the template no longer
// applies to.
func (r *Repository) ClearInvalidDefaults(ctx context.Context, templateID int64) error {
	_, err := r.db.ExecContext(ctx, `
UPDATE plant_types SET default_label_template_id = NULL
WHERE default_label_template_id = ?1
  AND NOT EXISTS (SELECT 1 FROM label_templates WHERE id = ?1 AND applies_to_all = 1)
  AND id NOT IN (SELECT plant_type_id FROM label_template_types WHERE template_id = ?1)`, templateID)
	if err != nil {
		return fmt.Errorf("clear default templates: %w", err)
	}
	return nil
}

// mapConstraintError turns SQLite's UNIQUE error into ErrDuplicate.
func mapConstraintError(err error) error {
	if strings.Contains(err.Error(), "UNIQUE constraint failed") {
		return ErrDuplicate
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
