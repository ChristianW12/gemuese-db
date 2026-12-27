package label

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"time"

	"gemuese-db/internal/database"
	"gemuese-db/internal/schema"
)

var (
	errFormatGone   = errors.New("Das Bogenformat existiert nicht mehr")
	errTemplateGone = errors.New("Die Vorlage existiert nicht mehr")
	errTypeGone     = errors.New("Die Art existiert nicht mehr")
)

// Service is the API the frontend uses for sheet formats and label templates.
// Its exported methods become TypeScript functions via the Wails bindings.
// Error messages are German because they are shown to the user.
type Service struct {
	db     *sql.DB
	repo   *Repository
	schema *schema.Repository
}

// NewService creates the service. db is needed for transactions, the schema
// repository to check the types and columns a template refers to.
func NewService(db *sql.DB, repo *Repository, schemaRepo *schema.Repository) *Service {
	return &Service{db: db, repo: repo, schema: schemaRepo}
}

// --- Sheet formats ---

// ListSheetFormats returns all formats with the number of templates using them.
func (s *Service) ListSheetFormats(ctx context.Context) ([]SheetFormat, error) {
	return s.repo.Formats(ctx)
}

// CreateSheetFormat adds a new format.
func (s *Service) CreateSheetFormat(ctx context.Context, in SheetFormatInput) (SheetFormat, error) {
	in, err := cleanFormat(in)
	if err != nil {
		return SheetFormat{}, err
	}
	id, err := s.repo.InsertFormat(ctx, in)
	if err != nil {
		return SheetFormat{}, formatError(err, in.Name)
	}
	return s.repo.Format(ctx, id)
}

// UpdateSheetFormat changes a format. The change applies to all templates using it.
func (s *Service) UpdateSheetFormat(ctx context.Context, id int64, in SheetFormatInput) (SheetFormat, error) {
	in, err := cleanFormat(in)
	if err != nil {
		return SheetFormat{}, err
	}

	err = database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		// A smaller label must still have room inside the margins of its templates.
		name, padding, used, err := repo.WidestPadding(ctx, id)
		if err != nil {
			return err
		}
		if used && !paddingFits(padding, in) {
			return fmt.Errorf("Das Etikett ist zu klein für den Innenabstand der Vorlage „%s“ (%s mm)", name, formatMM(padding))
		}
		return repo.UpdateFormat(ctx, id, in)
	})
	if err != nil {
		return SheetFormat{}, formatError(err, in.Name)
	}
	return s.repo.Format(ctx, id)
}

// DeleteSheetFormat removes a format, but only if no template uses it.
func (s *Service) DeleteSheetFormat(ctx context.Context, id int64) error {
	f, err := s.repo.Format(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil // already gone
	}
	if err != nil {
		return err
	}
	if f.TemplateCount == 1 {
		return fmt.Errorf("„%s“ wird noch von 1 Vorlage verwendet und kann daher nicht gelöscht werden", f.Name)
	}
	if f.TemplateCount > 1 {
		return fmt.Errorf("„%s“ wird noch von %d Vorlagen verwendet und kann daher nicht gelöscht werden", f.Name, f.TemplateCount)
	}

	err = s.repo.DeleteFormat(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	return err
}

// --- Templates ---

// ListTemplates returns all templates with types, fields and defaults.
func (s *Service) ListTemplates(ctx context.Context) ([]Template, error) {
	var list []Template
	// The transaction keeps other calls from writing between the queries.
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		var err error
		list, err = s.repo.WithTx(tx).Templates(ctx)
		return err
	})
	return list, err
}

// GetTemplate returns one template.
func (s *Service) GetTemplate(ctx context.Context, id int64) (Template, error) {
	var t Template
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		var err error
		t, err = s.repo.WithTx(tx).Template(ctx, id)
		return err
	})
	return t, templateError(err, "")
}

// CreateTemplate saves a new template with its types and fields.
func (s *Service) CreateTemplate(ctx context.Context, in TemplateInput) (Template, error) {
	var id int64
	// Template, types and fields are saved together: either all succeed or nothing changes.
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		var err error
		if in, err = s.prepare(ctx, tx, in); err != nil {
			return err
		}
		repo := s.repo.WithTx(tx)
		if id, err = repo.InsertTemplate(ctx, in, now()); err != nil {
			return err
		}
		return repo.ReplaceContent(ctx, id, in)
	})
	if err != nil {
		return Template{}, templateError(err, in.Name)
	}
	return s.GetTemplate(ctx, id)
}

// UpdateTemplate saves changes to a template. All fields are replaced. Types
// the template no longer applies to lose it as their default.
func (s *Service) UpdateTemplate(ctx context.Context, id int64, in TemplateInput) (Template, error) {
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		var err error
		if in, err = s.prepare(ctx, tx, in); err != nil {
			return err
		}
		repo := s.repo.WithTx(tx)
		if err := repo.UpdateTemplate(ctx, id, in, now()); err != nil {
			return err
		}
		if err := repo.ReplaceContent(ctx, id, in); err != nil {
			return err
		}
		return repo.ClearInvalidDefaults(ctx, id)
	})
	if err != nil {
		return Template{}, templateError(err, in.Name)
	}
	return s.GetTemplate(ctx, id)
}

// DuplicateTemplate copies a template under a free name, e.g. "Klein (Kopie)".
// The copy is not the default of any type.
func (s *Service) DuplicateTemplate(ctx context.Context, id int64) (Template, error) {
	var copyID int64
	err := database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		t, err := repo.Template(ctx, id)
		if err != nil {
			return err
		}
		in := TemplateInput{
			SheetFormatID: t.SheetFormatID,
			AppliesToAll:  t.AppliesToAll,
			PlantTypeIDs:  t.PlantTypeIDs,
			Padding:       t.Padding,
			Image:         t.Image,
		}
		for _, f := range t.Fields {
			in.Fields = append(in.Fields, f.FieldInput)
		}
		if in.Name, err = freeCopyName(ctx, repo, t.Name); err != nil {
			return err
		}
		if copyID, err = repo.InsertTemplate(ctx, in, now()); err != nil {
			return err
		}
		return repo.ReplaceContent(ctx, copyID, in)
	})
	if err != nil {
		return Template{}, templateError(err, "")
	}
	return s.GetTemplate(ctx, copyID)
}

// DeleteTemplate removes a template. Types using it as default have none afterwards.
func (s *Service) DeleteTemplate(ctx context.Context, id int64) error {
	err := s.repo.DeleteTemplate(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return nil // already gone
	}
	return err
}

// SetDefaultTemplate sets the template that is preselected when printing
// entries of a type. A nil templateID removes the default.
func (s *Service) SetDefaultTemplate(ctx context.Context, plantTypeID int64, templateID *int64) error {
	return database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		repo := s.repo.WithTx(tx)
		if templateID != nil {
			t, err := repo.Template(ctx, *templateID)
			if err != nil {
				return templateError(err, "")
			}
			if !t.AppliesToAll && !slices.Contains(t.PlantTypeIDs, plantTypeID) {
				return fmt.Errorf("Die Vorlage „%s“ gilt nicht für diese Art", t.Name)
			}
		}
		err := repo.SetDefault(ctx, plantTypeID, templateID)
		if errors.Is(err, ErrNotFound) {
			return errTypeGone
		}
		return err
	})
}

// prepare validates the input against the current formats, types and columns.
// It reads inside tx, so nothing can change between the check and saving.
func (s *Service) prepare(ctx context.Context, tx *sql.Tx, in TemplateInput) (TemplateInput, error) {
	format, err := s.repo.WithTx(tx).Format(ctx, in.SheetFormatID)
	if errors.Is(err, ErrNotFound) {
		return in, errors.New("Bitte ein Bogenformat wählen")
	}
	if err != nil {
		return in, err
	}
	types, err := s.schema.WithTx(tx).ListTypes(ctx)
	if err != nil {
		return in, err
	}
	return cleanTemplate(in, format.SheetFormatInput, types)
}

// freeCopyName returns the first unused name of the form "Name (Kopie)",
// "Name (Kopie 2)" and so on. Long names are cut to keep the length limit.
func freeCopyName(ctx context.Context, repo *Repository, name string) (string, error) {
	for i := 1; ; i++ {
		suffix := " (Kopie)"
		if i > 1 {
			suffix = fmt.Sprintf(" (Kopie %d)", i)
		}
		base := []rune(name)
		if limit := maxNameLength - len([]rune(suffix)); len(base) > limit {
			base = base[:limit]
		}
		candidate := string(base) + suffix
		exists, err := repo.TemplateNameExists(ctx, candidate)
		if err != nil {
			return "", err
		}
		if !exists {
			return candidate, nil
		}
	}
}

// formatError translates technical errors of a sheet format into messages for the user.
func formatError(err error, name string) error {
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("Das Bogenformat „%s“ gibt es bereits", name)
	case errors.Is(err, ErrNotFound):
		return errFormatGone
	}
	return err
}

// templateError translates technical errors of a template into messages for the user.
func templateError(err error, name string) error {
	switch {
	case errors.Is(err, ErrDuplicate):
		return fmt.Errorf("Die Vorlage „%s“ gibt es bereits", name)
	case errors.Is(err, ErrNotFound):
		return errTemplateGone
	}
	return err
}

// now returns the current time as ISO 8601 text in UTC.
func now() string {
	return time.Now().UTC().Format(time.RFC3339)
}
