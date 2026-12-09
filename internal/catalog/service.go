package catalog

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

// maxNameLength limits names to a sensible length for labels and lists.
const maxNameLength = 100

// Service is the API the frontend uses for varieties, genera and colors.
// Its exported methods become TypeScript functions via the Wails bindings.
// Error messages are German because they are shown to the user.
type Service struct {
	repo *Repository
}

// NewService creates a service using repo for data access.
func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

// All returns varieties, genera and colors in one call.
func (s *Service) All(ctx context.Context) (Catalog, error) {
	var c Catalog
	var err error

	if c.Varieties, err = s.repo.List(ctx, KindVariety); err != nil {
		return Catalog{}, err
	}
	if c.Genera, err = s.repo.List(ctx, KindGenus); err != nil {
		return Catalog{}, err
	}
	if c.Colors, err = s.repo.List(ctx, KindColor); err != nil {
		return Catalog{}, err
	}
	return c, nil
}

// Create adds a new value, e.g. a new color.
func (s *Service) Create(ctx context.Context, kind Kind, name string) (Item, error) {
	name, err := cleanName(name)
	if err != nil {
		return Item{}, err
	}

	item, err := s.repo.Create(ctx, kind, name)
	if errors.Is(err, ErrDuplicate) {
		return Item{}, fmt.Errorf("„%s“ gibt es bereits", name)
	}
	return item, err
}

// Rename changes the name of an existing value.
func (s *Service) Rename(ctx context.Context, kind Kind, id int64, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}

	err = s.repo.Rename(ctx, kind, id, name)
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("„%s“ gibt es bereits", name)
	case errors.Is(err, ErrNotFound):
		return errors.New("Der Wert existiert nicht mehr")
	}
	return err
}

// Delete removes a value, but only if no entry uses it anymore.
func (s *Service) Delete(ctx context.Context, kind Kind, id int64) error {
	n, err := s.repo.UsageCount(ctx, kind, id)
	if err != nil {
		return err
	}
	if n > 0 {
		if n == 1 {
			return errors.New("Wird noch von 1 Eintrag verwendet")
		}
		return fmt.Errorf("Wird noch von %d Einträgen verwendet", n)
	}

	err = s.repo.Delete(ctx, kind, id)
	if errors.Is(err, ErrNotFound) {
		return nil // already gone, nothing to do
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
