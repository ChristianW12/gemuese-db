package entry

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"gemuese-db/internal/database"
	"gemuese-db/internal/image"
	"gemuese-db/internal/schema"
)

const (
	maxNameLength        = 200
	maxNumberLength      = 100
	maxDescriptionLength = 25000
	maxValueLength       = 1000 // text attributes
)

// Service is the API the frontend uses for entries.
// Error messages are German because they are shown to the user.
type Service struct {
	db      *sql.DB
	repo    *Repository
	schema  *schema.Repository
	images  *image.Repository
	storage *image.Storage
}

// NewService creates the entry service. It needs the database handle to run
// transactions, the schema repository to validate attribute values, and the
// image repository and storage to link and delete images.
func NewService(db *sql.DB, repo *Repository, schemaRepo *schema.Repository, images *image.Repository, storage *image.Storage) *Service {
	return &Service{db: db, repo: repo, schema: schemaRepo, images: images, storage: storage}
}

// List returns all entries in short form for lists and tables.
func (s *Service) List(ctx context.Context) ([]Summary, error) {
	return s.repo.List(ctx)
}

// ListByType returns all entries of one type with all their fields for the table view.
func (s *Service) ListByType(ctx context.Context, typeID int64) ([]Row, error) {
	return s.repo.ListByType(ctx, typeID)
}

// Get returns one entry including its images.
func (s *Service) Get(ctx context.Context, id int64) (Entry, error) {
	e, err := s.repo.Get(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return Entry{}, errors.New("Der Eintrag existiert nicht mehr")
	}
	if err != nil {
		return Entry{}, err
	}

	if e.Images, err = s.images.ListByEntry(ctx, id); err != nil {
		return Entry{}, err
	}
	return e, nil
}

// Create saves a new entry with its attribute values and links the given images to it.
func (s *Service) Create(ctx context.Context, in Input) (Entry, error) {
	in, err := s.prepare(ctx, in)
	if err != nil {
		return Entry{}, err
	}

	var id int64
	// Entry, values and image links are saved together: either all succeed or nothing changes.
	err = database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		var err error
		if id, err = repo.Insert(ctx, in, now()); err != nil {
			return err
		}
		if err := repo.ReplaceValues(ctx, id, in.Values); err != nil {
			return err
		}
		return s.linkImages(ctx, tx, id, in)
	})
	if err != nil {
		return Entry{}, friendlyError(err)
	}

	return s.Get(ctx, id)
}

// Update saves changes to an entry. Images missing from in.ImageIDs are deleted.
// All attribute values are replaced, so changing the type removes the values
// of the old type.
func (s *Service) Update(ctx context.Context, id int64, in Input) (Entry, error) {
	in, err := s.prepare(ctx, in)
	if err != nil {
		return Entry{}, err
	}

	var removed []string
	err = database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		if err := repo.Update(ctx, id, in, now()); err != nil {
			return err
		}
		if err := repo.ReplaceValues(ctx, id, in.Values); err != nil {
			return err
		}
		// Delete images the user removed in the form and remember their files.
		var err error
		if removed, err = s.images.WithTx(tx).DeleteFromEntryExcept(ctx, id, in.ImageIDs); err != nil {
			return err
		}
		return s.linkImages(ctx, tx, id, in)
	})
	if err != nil {
		return Entry{}, friendlyError(err)
	}

	// Files are removed only after the commit. If this fails, the database is
	// still correct and the startup cleanup removes the leftover files later.
	if err := s.storage.RemoveAll(removed); err != nil {
		log.Printf("remove images of entry %d: %v", id, err)
	}

	return s.Get(ctx, id)
}

// UpdateRows saves changed rows of the table view. All rows must be entries of
// the given type. They are saved together: if one row is invalid, nothing changes.
// Option names that a select attribute does not have yet are created with them.
// Types and images of the entries are not touched.
func (s *Service) UpdateRows(ctx context.Context, typeID int64, rows []RowInput) error {
	attrs, err := s.typeAttributes(ctx, typeID)
	if err != nil {
		return err
	}

	return database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		schemaRepo := s.schema.WithTx(tx)
		ts := now()
		for _, row := range rows {
			in, err := clean(Input{
				Name:        row.Name,
				Number:      row.Number,
				Description: row.Description,
				PlantTypeID: typeID,
				Available:   row.Available,
			})
			if err != nil {
				return rowError(row, err)
			}
			values, err := resolveOptions(ctx, schemaRepo, attrs, row.Values)
			if err != nil {
				return rowError(row, err)
			}
			if in.Values, err = cleanValues(attrs, values); err != nil {
				return rowError(row, err)
			}

			current, err := repo.Basics(ctx, row.ID)
			if err != nil {
				return rowError(row, friendlyError(err))
			}
			if current.PlantTypeID != typeID {
				return rowError(row, errors.New("Der Eintrag gehört inzwischen zu einer anderen Art. Bitte die Seite neu laden."))
			}
			if err := repo.Update(ctx, row.ID, in, ts); err != nil {
				return rowError(row, friendlyError(err))
			}
			if err := repo.ReplaceValues(ctx, row.ID, in.Values); err != nil {
				return rowError(row, friendlyError(err))
			}
		}
		return nil
	})
}

// resolveOptions replaces option names in values by the ids of the options. A
// name the attribute does not have yet is created and added to attrs, so later
// rows with the same name use the same option.
func resolveOptions(ctx context.Context, repo *schema.Repository, attrs map[int64]schema.Attribute, values []ValueInput) ([]ValueInput, error) {
	out := slices.Clone(values)
	for i, v := range out {
		a, ok := attrs[v.AttributeID]
		if !ok || a.FieldType != schema.FieldSelect || v.OptionID != nil || strings.TrimSpace(v.Value) == "" {
			continue
		}
		name, err := schema.CleanName(v.Value)
		if err != nil {
			return nil, fmt.Errorf("„%s“: %w", a.Name, err)
		}

		// The exact spelling wins, because the database only ignores the case of
		// ASCII letters and may contain both "Grün" and "GRÜN".
		index := slices.IndexFunc(a.Options, func(o schema.Option) bool { return o.Name == name })
		if index < 0 {
			index = slices.IndexFunc(a.Options, func(o schema.Option) bool { return strings.EqualFold(o.Name, name) })
		}
		if index < 0 {
			o, err := repo.CreateOption(ctx, a.ID, name)
			if err != nil {
				return nil, fmt.Errorf("„%s“ konnte bei „%s“ nicht angelegt werden: %w", name, a.Name, err)
			}
			index = len(a.Options)
			a.Options = append(a.Options, o)
			attrs[a.ID] = a
		}
		out[i].OptionID = &a.Options[index].ID
	}
	return out, nil
}

// rowError names the entry a message belongs to, so it can be found in the table.
func rowError(row RowInput, err error) error {
	name := strings.TrimSpace(row.Name)
	if name == "" {
		return err
	}
	return fmt.Errorf("%s: %w", name, err)
}

// Delete removes an entry together with all its images.
func (s *Service) Delete(ctx context.Context, id int64) error {
	var files []string
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		// Read the file names first, because CASCADE removes the rows with the entry.
		var err error
		if files, err = s.images.WithTx(tx).FilenamesByEntry(ctx, id); err != nil {
			return err
		}
		return s.repo.WithTx(tx).Delete(ctx, id)
	})
	if errors.Is(err, ErrNotFound) {
		return nil // already deleted
	}
	if err != nil {
		return err
	}

	if err := s.storage.RemoveAll(files); err != nil {
		log.Printf("remove images of entry %d: %v", id, err)
	}
	return nil
}

// linkImages assigns the images to the entry and sets the cover.
// Without a valid cover choice the first image becomes the cover.
func (s *Service) linkImages(ctx context.Context, tx *sql.Tx, entryID int64, in Input) error {
	if len(in.ImageIDs) == 0 {
		return nil
	}
	cover := in.ImageIDs[0]
	if in.CoverImageID != nil && slices.Contains(in.ImageIDs, *in.CoverImageID) {
		cover = *in.CoverImageID
	}
	return s.images.WithTx(tx).AssignToEntry(ctx, entryID, in.ImageIDs, cover)
}

// prepare validates the base fields and the attribute values of in.
func (s *Service) prepare(ctx context.Context, in Input) (Input, error) {
	in, err := clean(in)
	if err != nil {
		return in, err
	}
	attrs, err := s.typeAttributes(ctx, in.PlantTypeID)
	if err != nil {
		return in, err
	}
	in.Values, err = cleanValues(attrs, in.Values)
	return in, err
}

// typeAttributes checks that the type exists and returns its attributes by id.
func (s *Service) typeAttributes(ctx context.Context, typeID int64) (map[int64]schema.Attribute, error) {
	if typeID == 0 {
		return nil, errors.New("Bitte eine Obst-/Gemüse-Art wählen")
	}
	if _, err := s.schema.TypeName(ctx, typeID); err != nil {
		if errors.Is(err, schema.ErrNotFound) {
			return nil, errors.New("Die gewählte Art existiert nicht mehr. Bitte neu auswählen.")
		}
		return nil, err
	}

	attrs, err := s.schema.Attributes(ctx, typeID)
	if err != nil {
		return nil, err
	}
	byID := make(map[int64]schema.Attribute, len(attrs))
	for _, a := range attrs {
		byID[a.ID] = a
	}
	return byID, nil
}

// cleanValues checks that every value belongs to one of the attributes and fits
// its field type. It returns only the filled values in normalized form; empty
// fields are dropped.
func cleanValues(byID map[int64]schema.Attribute, values []ValueInput) ([]ValueInput, error) {
	out := []ValueInput{}
	seen := map[int64]bool{}
	for _, v := range values {
		a, ok := byID[v.AttributeID]
		if !ok || seen[v.AttributeID] {
			return nil, errors.New("Die Eigenschaften passen nicht zur gewählten Art. Bitte die Seite neu laden.")
		}
		seen[v.AttributeID] = true

		clean, filled, err := cleanValue(a, v)
		if err != nil {
			return nil, err
		}
		if filled {
			out = append(out, clean)
		}
	}
	return out, nil
}

// cleanValue validates a single value against its attribute.
// filled is false when the field is empty and nothing should be stored.
func cleanValue(a schema.Attribute, v ValueInput) (clean ValueInput, filled bool, err error) {
	clean = ValueInput{AttributeID: a.ID}

	if a.FieldType == schema.FieldSelect {
		if v.OptionID == nil {
			return clean, false, nil
		}
		for _, o := range a.Options {
			if o.ID == *v.OptionID {
				clean.OptionID = &o.ID
				return clean, true, nil
			}
		}
		return clean, false, fmt.Errorf("Der Auswahlwert für „%s“ existiert nicht mehr. Bitte neu auswählen.", a.Name)
	}

	value := strings.TrimSpace(v.Value)
	if value == "" {
		return clean, false, nil
	}

	switch a.FieldType {
	case schema.FieldText:
		if len([]rune(value)) > maxValueLength {
			return clean, false, fmt.Errorf("„%s“ darf höchstens %d Zeichen lang sein", a.Name, maxValueLength)
		}
	case schema.FieldNumber:
		// A German decimal comma is accepted and stored as a dot.
		f, err := strconv.ParseFloat(strings.ReplaceAll(value, ",", "."), 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return clean, false, fmt.Errorf("„%s“ muss eine Zahl sein", a.Name)
		}
		value = strconv.FormatFloat(f, 'f', -1, 64)
	case schema.FieldDate:
		if _, err := time.Parse(time.DateOnly, value); err != nil {
			return clean, false, fmt.Errorf("„%s“ muss ein gültiges Datum sein", a.Name)
		}
	case schema.FieldBoolean:
		if value != "1" && value != "0" {
			return clean, false, fmt.Errorf("„%s“ muss Ja oder Nein sein", a.Name)
		}
	case schema.FieldMonths:
		months, ok := cleanMonths(value)
		if !ok {
			return clean, false, fmt.Errorf("„%s“ darf nur Monate von 1 bis 12 enthalten", a.Name)
		}
		value = months
	default:
		return clean, false, fmt.Errorf("unknown field type %q", a.FieldType)
	}

	clean.Value = value
	return clean, true, nil
}

// CleanValue validates and normalizes one attribute value against its attribute.
// It is exported so the CSV importer can validate values without a full entry.
func CleanValue(a schema.Attribute, v ValueInput) (ValueInput, bool, error) {
	return cleanValue(a, v)
}

// cleanMonths turns a list of month numbers into its stored form: sorted and
// without duplicates, e.g. "4,2,3" into "2,3,4". ok is false for anything else.
func cleanMonths(value string) (months string, ok bool) {
	var list []int
	for _, part := range strings.Split(value, ",") {
		m, err := strconv.Atoi(strings.TrimSpace(part))
		if err != nil || m < 1 || m > 12 {
			return "", false
		}
		list = append(list, m)
	}
	slices.Sort(list)

	var parts []string
	for _, m := range slices.Compact(list) {
		parts = append(parts, strconv.Itoa(m))
	}
	return strings.Join(parts, ","), true
}

// clean trims the text fields and validates the input.
func clean(in Input) (Input, error) {
	in.Name = strings.TrimSpace(in.Name)
	in.Number = strings.TrimSpace(in.Number)
	in.Description = strings.TrimSpace(in.Description)

	if in.Name == "" {
		return in, errors.New("Bitte einen Namen eingeben")
	}
	if len([]rune(in.Name)) > maxNameLength {
		return in, fmt.Errorf("Der Name darf höchstens %d Zeichen lang sein", maxNameLength)
	}
	if len([]rune(in.Number)) > maxNumberLength {
		return in, fmt.Errorf("Die Nummer darf höchstens %d Zeichen lang sein", maxNumberLength)
	}
	if len([]rune(in.Description)) > maxDescriptionLength {
		return in, fmt.Errorf("Die Beschreibung darf höchstens %d Zeichen lang sein", maxDescriptionLength)
	}

	// Remove duplicate image IDs, keeping the order (the first one may become the cover).
	seen := map[int64]bool{}
	ids := in.ImageIDs[:0:0]
	for _, id := range in.ImageIDs {
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	in.ImageIDs = ids

	return in, nil
}

// friendlyError translates technical errors into messages for the user.
func friendlyError(err error) error {
	switch {
	case errors.Is(err, ErrNotFound):
		return errors.New("Der Eintrag existiert nicht mehr")
	case strings.Contains(err.Error(), "FOREIGN KEY constraint failed"):
		return errors.New("Die Art oder ein Auswahlwert existiert nicht mehr. Bitte neu auswählen.")
	case strings.Contains(err.Error(), "plant_type_id is required"):
		return errors.New("Bitte eine Obst-/Gemüse-Art wählen")
	}
	return err
}

// now returns the current time as ISO 8601 text in UTC.
func now() string {
	return time.Now().UTC().Format(time.RFC3339)
}
