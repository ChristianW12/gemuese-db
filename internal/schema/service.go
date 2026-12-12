package schema

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"gemuese-db/internal/database"
)

// maxNameLength limits names of types, attributes and options.
const maxNameLength = 100

// Service is the API the frontend uses for types, attributes and options.
// Its exported methods become TypeScript functions via the Wails bindings.
// Error messages are German because they are shown to the user.
type Service struct {
	db   *sql.DB
	repo *Repository
}

// NewService creates the service. db is needed for transactions.
func NewService(db *sql.DB, repo *Repository) *Service {
	return &Service{db: db, repo: repo}
}

// --- Plant types ---

// ListTypes returns all types with entry counts, attributes and options.
func (s *Service) ListTypes(ctx context.Context) ([]PlantType, error) {
	return s.repo.ListTypes(ctx)
}

// CreateType adds a new fruit or vegetable type.
func (s *Service) CreateType(ctx context.Context, name string) (PlantType, error) {
	name, err := cleanName(name)
	if err != nil {
		return PlantType{}, err
	}
	t, err := s.repo.CreateType(ctx, name)
	if errors.Is(err, ErrDuplicate) {
		return PlantType{}, fmt.Errorf("Die Art „%s“ gibt es bereits", name)
	}
	return t, err
}

// RenameType changes the name of a type.
func (s *Service) RenameType(ctx context.Context, id int64, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	err = s.repo.RenameType(ctx, id, name)
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("Die Art „%s“ gibt es bereits", name)
	case errors.Is(err, ErrNotFound):
		return errors.New("Die Art existiert nicht mehr")
	}
	return err
}

// DeleteType removes a type and its attributes, but only if no entry uses it.
func (s *Service) DeleteType(ctx context.Context, id int64) error {
	name, err := s.repo.TypeName(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil // already gone
	}
	if err != nil {
		return err
	}

	n, err := s.repo.EntryCount(ctx, id)
	if err != nil {
		return err
	}
	if n == 1 {
		return fmt.Errorf("„%s“ wird noch von 1 Eintrag verwendet und kann daher nicht gelöscht werden", name)
	}
	if n > 1 {
		return fmt.Errorf("„%s“ wird noch von %d Einträgen verwendet und kann daher nicht gelöscht werden", name, n)
	}

	err = s.repo.DeleteType(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

// --- Attributes ---

// CreateAttribute adds a column to a type. It is appended at the end and is
// empty for all existing entries of the type.
func (s *Service) CreateAttribute(ctx context.Context, typeID int64, name string, fieldType FieldType) (Attribute, error) {
	name, err := cleanName(name)
	if err != nil {
		return Attribute{}, err
	}
	if !fieldType.valid() {
		return Attribute{}, errors.New("Bitte einen gültigen Feldtyp wählen")
	}

	a, err := s.repo.CreateAttribute(ctx, typeID, name, fieldType)
	switch {
	case errors.Is(err, ErrDuplicate):
		return Attribute{}, fmt.Errorf("Die Spalte „%s“ gibt es bei dieser Art bereits", name)
	case errors.Is(err, ErrNotFound):
		return Attribute{}, errors.New("Die Art existiert nicht mehr")
	}
	return a, err
}

// RenameAttribute changes the name of a column. The field type cannot be
// changed, because existing values might not fit the new type.
func (s *Service) RenameAttribute(ctx context.Context, id int64, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	err = s.repo.RenameAttribute(ctx, id, name)
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("Die Spalte „%s“ gibt es bei dieser Art bereits", name)
	case errors.Is(err, ErrNotFound):
		return errors.New("Die Spalte existiert nicht mehr")
	}
	return err
}

// ReorderAttributes stores a new column order for a type. orderedIDs must
// contain every attribute of the type exactly once.
func (s *Service) ReorderAttributes(ctx context.Context, typeID int64, orderedIDs []int64) error {
	return database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		attrs, err := repo.Attributes(ctx, typeID)
		if err != nil {
			return err
		}

		// The new order must be a permutation of the current attributes.
		known := make(map[int64]bool, len(attrs))
		for _, a := range attrs {
			known[a.ID] = true
		}
		if len(orderedIDs) != len(attrs) {
			return errors.New("Die Spalten wurden inzwischen geändert. Bitte die Seite neu laden.")
		}
		for _, id := range orderedIDs {
			if !known[id] {
				return errors.New("Die Spalten wurden inzwischen geändert. Bitte die Seite neu laden.")
			}
			delete(known, id) // catches duplicates in orderedIDs
		}

		for i, id := range orderedIDs {
			if err := repo.SetSortOrder(ctx, typeID, id, i+1); err != nil {
				return err
			}
		}
		return nil
	})
}

// DeleteAttribute removes a column together with all values stored for it.
// The frontend asks for confirmation first and shows how many values are lost.
func (s *Service) DeleteAttribute(ctx context.Context, id int64) error {
	err := s.repo.DeleteAttribute(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil // already gone
	}
	return err
}

// --- Options ---

// CreateOption adds a value to a select column, e.g. "festkochend".
func (s *Service) CreateOption(ctx context.Context, attributeID int64, name string) (Option, error) {
	name, err := cleanName(name)
	if err != nil {
		return Option{}, err
	}

	ft, err := s.repo.AttributeFieldType(ctx, attributeID)
	if errors.Is(err, ErrNotFound) {
		return Option{}, errors.New("Die Spalte existiert nicht mehr")
	}
	if err != nil {
		return Option{}, err
	}
	if ft != FieldSelect {
		return Option{}, errors.New("Nur Auswahl-Spalten haben Auswahlwerte")
	}

	o, err := s.repo.CreateOption(ctx, attributeID, name)
	if errors.Is(err, ErrDuplicate) {
		return Option{}, fmt.Errorf("„%s“ gibt es bereits", name)
	}
	return o, err
}

// RenameOption changes the name of a value. All entries using it show the new name.
func (s *Service) RenameOption(ctx context.Context, id int64, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	err = s.repo.RenameOption(ctx, id, name)
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("„%s“ gibt es bereits", name)
	case errors.Is(err, ErrNotFound):
		return errors.New("Der Wert existiert nicht mehr")
	}
	return err
}

// DeleteOption removes a value, but only if no entry uses it anymore.
func (s *Service) DeleteOption(ctx context.Context, id int64) error {
	n, err := s.repo.OptionUsage(ctx, id)
	if err != nil {
		return err
	}
	if n == 1 {
		return errors.New("Wird noch von 1 Eintrag verwendet")
	}
	if n > 1 {
		return fmt.Errorf("Wird noch von %d Einträgen verwendet", n)
	}

	err = s.repo.DeleteOption(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

// cleanName trims surrounding spaces and validates the length.
func cleanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", errors.New("Der Name darf nicht leer sein")
	}
	if len([]rune(name)) > maxNameLength {
		return "", fmt.Errorf("Der Name darf höchstens %d Zeichen lang sein", maxNameLength)
	}
	return name, nil
}
