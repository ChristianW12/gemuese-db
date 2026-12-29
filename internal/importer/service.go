package importer

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/schema"
)

// Length limits mirror the entry and schema services so the import enforces
// the same rules the forms do.
const (
	maxNameLength        = 200
	maxNumberLength      = 100
	maxDescriptionLength = 25000
	maxTypeLength        = 100
	maxAttributeLength   = 100
)

// Service reads CSV and Excel files and imports their rows as entries and attributes.
// Its exported methods become TypeScript functions via the Wails bindings.
type Service struct {
	db      *sql.DB
	dbPath  string
	schema  *schema.Repository
	entries *entry.Repository
}

// NewService creates the importer service.
func NewService(db *sql.DB, dbPath string, schemaRepo *schema.Repository, entryRepo *entry.Repository) *Service {
	return &Service{db: db, dbPath: dbPath, schema: schemaRepo, entries: entryRepo}
}

// Analyze reads the file and returns the columns after the fixed ones with
// their detected types. Columns without a header are empty and left out.
func (s *Service) Analyze(ctx context.Context, path string) (Analysis, error) {
	t, err := readTable(path)
	if err != nil {
		return Analysis{}, err
	}
	columns := []Column{}
	for i := fixedColumns; i < len(t.header); i++ {
		if t.header[i] == "" {
			continue
		}
		values := t.column(i)
		columns = append(columns, Column{
			Index:    i,
			Header:   t.header[i],
			Samples:  samples(values, 5),
			Detected: detectType(values),
		})
	}
	return Analysis{Columns: columns, RowCount: len(t.rows)}, nil
}

// Preview runs a dry run and returns exactly what Apply would do.
func (s *Service) Preview(ctx context.Context, path string, m Mapping) (Preview, error) {
	t, err := readTable(path)
	if err != nil {
		return Preview{}, err
	}
	p, err := s.buildPlan(ctx, t, m)
	if err != nil {
		return Preview{}, err
	}
	return p.preview(), nil
}

// Apply runs the import: it writes a backup, then imports all rows in one transaction.
func (s *Service) Apply(ctx context.Context, path string, m Mapping) (Result, error) {
	t, err := readTable(path)
	if err != nil {
		return Result{}, err
	}
	p, err := s.buildPlan(ctx, t, m)
	if err != nil {
		return Result{}, err
	}
	if len(p.rows) == 0 && len(p.newTypes) == 0 && len(p.newAttrs) == 0 {
		return Result{}, errors.New("Es gibt nichts zu importieren")
	}

	backup, err := database.BackupNow(ctx, s.db, s.dbPath, "import")
	if err != nil {
		return Result{}, err
	}

	if err := s.execute(ctx, p); err != nil {
		return Result{}, err
	}

	return Result{
		NewTypes:       len(p.newTypes),
		NewAttributes:  len(p.newAttrs),
		NewEntries:     p.newCount(),
		UpdatedEntries: p.updateCount(),
		Skipped:        len(p.issues),
		BackupPath:     backup,
		Errors:         p.issues,
	}, nil
}

// attributeColumns validates the mapping and returns the attribute columns in
// file order, so new attributes are created in the order of the file.
func attributeColumns(header []string, m Mapping) ([]attrColumn, error) {
	used := map[int]bool{}
	// use marks a column as taken and rejects fixed, unknown and repeated ones.
	use := func(col int) error {
		if col < fixedColumns || col >= len(header) || used[col] {
			return errors.New("Ungültige Spaltenzuordnung")
		}
		used[col] = true
		return nil
	}
	if m.AvailableColumn != -1 {
		if err := use(m.AvailableColumn); err != nil {
			return nil, err
		}
	}

	names := map[string]bool{}
	cols := make([]attrColumn, 0, len(m.Attributes))
	for _, ac := range m.Attributes {
		if err := use(ac.Column); err != nil {
			return nil, err
		}
		name := header[ac.Column]
		switch {
		case name == "":
			return nil, fmt.Errorf("Spalte %s hat keine Überschrift", columnLetters(ac.Column))
		case len([]rune(name)) > maxAttributeLength:
			return nil, fmt.Errorf("Die Überschrift von Spalte %s darf höchstens %d Zeichen lang sein", columnLetters(ac.Column), maxAttributeLength)
		case names[fold(name)]:
			return nil, fmt.Errorf("Die Spalte „%s“ kommt mehrfach vor", name)
		}
		names[fold(name)] = true

		ft := schema.FieldType(ac.FieldType)
		if !knownFieldType(ft) {
			return nil, fmt.Errorf("Unbekannter Feldtyp %q", ac.FieldType)
		}
		cols = append(cols, attrColumn{index: ac.Column, name: name, fieldType: ft})
	}
	slices.SortFunc(cols, func(a, b attrColumn) int { return a.index - b.index })
	return cols, nil
}

// buildPlan parses the rows against the schema and produces the plan of new
// types, new attributes and row operations. Nothing is written.
func (s *Service) buildPlan(ctx context.Context, t table, m Mapping) (*plan, error) {
	attrCols, err := attributeColumns(t.header, m)
	if err != nil {
		return nil, err
	}

	// Snapshot of the current schema.
	types, err := s.schema.ListTypes(ctx)
	if err != nil {
		return nil, err
	}
	typeByName := make(map[string]schema.PlantType, len(types))
	for _, t := range types {
		typeByName[fold(t.Name)] = t
	}

	p := &plan{types: types, issues: []Issue{}, rows: []plannedRow{}}
	newTypeSeen := map[string]bool{}
	newAttrSeen := map[string]bool{}

	for _, r := range t.rows {
		row, rowNo := r.cells, r.num
		name := strings.TrimSpace(cell(row, nameColumn))
		number := strings.TrimSpace(cell(row, numberColumn))
		description := strings.TrimSpace(cell(row, descriptionColumn))
		typeName := strings.TrimSpace(cell(row, typeColumn))

		if name == "" {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: "Zeile ohne Namen übersprungen"})
			continue
		}
		if typeName == "" {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: keine Art angegeben", name)})
			continue
		}
		if len([]rune(name)) > maxNameLength {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Der Name darf höchstens %d Zeichen lang sein", name, maxNameLength)})
			continue
		}
		if len([]rune(number)) > maxNumberLength {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Die Nummer darf höchstens %d Zeichen lang sein", name, maxNumberLength)})
			continue
		}
		if len([]rune(description)) > maxDescriptionLength {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Die Beschreibung darf höchstens %d Zeichen lang sein", name, maxDescriptionLength)})
			continue
		}
		if len([]rune(typeName)) > maxTypeLength {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Der Name der Art darf höchstens %d Zeichen lang sein", name, maxTypeLength)})
			continue
		}

		// Resolve the plant type, registering a new one when it does not exist.
		existingType, typeExists := typeByName[fold(typeName)]
		if typeExists {
			typeName = existingType.Name // canonical spelling
		} else if !newTypeSeen[fold(typeName)] {
			newTypeSeen[fold(typeName)] = true
			p.newTypes = append(p.newTypes, typeName)
		}

		// Resolve the entry by name (and number when the name is ambiguous).
		action, entryID, err := s.matchEntry(ctx, name, number)
		if err != nil {
			return nil, err
		}
		if action == "skip" {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: mehrere Einträge mit diesem Namen, Zuordnung nicht eindeutig", name)})
			continue
		}

		// A new type cannot be the type of an existing entry, and an update must
		// keep the entry's current type.
		if action == "update" && !typeExists {
			p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Die Art „%s“ passt nicht zum vorhandenen Eintrag", name, typeName)})
			continue
		}
		setTexts := false
		if action == "update" {
			old, err := s.entries.Basics(ctx, entryID)
			if err != nil {
				return nil, err
			}
			// Like all other cells, empty ones leave the entry unchanged.
			if number == "" {
				number = old.Number
			}
			if description == "" {
				description = old.Description
			}
			setTexts = number != old.Number || description != old.Description
			if old.PlantTypeID != existingType.ID {
				p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Die Art „%s“ weicht von der Art des Eintrags ab", name, typeName)})
				continue
			}
		}

		pr := plannedRow{row: rowNo, action: action, name: name, number: number, description: description, setTexts: setTexts, typeName: typeName, entryID: entryID, values: []plannedValue{}}

		if action == "new" {
			pr.available = true
			if av := strings.TrimSpace(cell(row, m.AvailableColumn)); av != "" {
				ok, err := parseAvailable(av)
				if err != nil {
					p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
					continue
				}
				pr.available = ok
			}
		}

		// Build and validate the attribute values.
		for _, ac := range attrCols {
			raw := strings.TrimSpace(cell(row, ac.index))
			if raw == "" {
				continue
			}
			attrName, ft := ac.name, ac.fieldType

			if typeExists {
				if a, ok := findAttribute(existingType, attrName); ok {
					pv, err := buildValue(a, raw, rowNo, name, p)
					if err != nil {
						continue
					}
					if pv != nil {
						pr.values = append(pr.values, *pv)
					}
					continue
				}
			}

			// New attribute. Select and months cannot be detected reliably and
			// are therefore never created automatically.
			if ft == schema.FieldSelect || ft == schema.FieldMonths {
				p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: neue Spalte „%s“ kann nicht automatisch als Auswahl oder Monate angelegt werden", name, attrName)})
				continue
			}
			key := fold(typeName) + "\x00" + fold(attrName)
			if !newAttrSeen[key] {
				newAttrSeen[key] = true
				p.newAttrs = append(p.newAttrs, newAttr{typeName: typeName, name: attrName, fieldType: ft})
			}
			pv, err := buildNewValue(attrName, ft, raw, rowNo, name, p)
			if err != nil {
				continue
			}
			if pv != nil {
				pr.values = append(pr.values, *pv)
			}
		}

		// An update with nothing to set changes nothing and is skipped.
		if action == "update" && len(pr.values) == 0 && !setTexts {
			continue
		}
		p.rows = append(p.rows, pr)
	}

	return p, nil
}

// matchEntry resolves a row to an existing entry or "new". It returns "skip"
// when the name is ambiguous and the number does not disambiguate.
func (s *Service) matchEntry(ctx context.Context, name, number string) (string, int64, error) {
	ids, err := s.entries.IDsByName(ctx, name)
	if err != nil {
		return "", 0, err
	}
	switch len(ids) {
	case 0:
		return "new", 0, nil
	case 1:
		return "update", ids[0], nil
	}
	if number != "" {
		numIDs, err := s.entries.IDsByNumber(ctx, number)
		if err != nil {
			return "", 0, err
		}
		// Only entries that also have the name count. The number alone may
		// belong to a completely different entry.
		numIDs = slices.DeleteFunc(numIDs, func(id int64) bool { return !slices.Contains(ids, id) })
		if len(numIDs) == 1 {
			return "update", numIDs[0], nil
		}
	}
	return "skip", 0, nil
}

// findAttribute returns the attribute of t with the given name, ignoring case.
func findAttribute(t schema.PlantType, name string) (schema.Attribute, bool) {
	for _, a := range t.Attributes {
		if fold(a.Name) == fold(name) {
			return a, true
		}
	}
	return schema.Attribute{}, false
}

// buildValue validates a value against an existing attribute and returns the
// planned value, or nil when nothing should be stored.
func buildValue(a schema.Attribute, raw string, rowNo int, name string, p *plan) (*plannedValue, error) {
	if a.FieldType == schema.FieldSelect {
		for _, o := range a.Options {
			if fold(o.Name) == fold(raw) {
				oid := o.ID
				_, filled, err := entry.CleanValue(a, entry.ValueInput{AttributeID: a.ID, OptionID: &oid})
				if err != nil {
					p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
					return nil, err
				}
				if !filled {
					return nil, nil
				}
				return &plannedValue{attributeName: a.Name, optionID: &oid}, nil
			}
		}
		p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: Der Auswahlwert „%s“ für „%s“ existiert nicht", name, raw, a.Name)})
		return nil, errors.New("unbekannter Auswahlwert")
	}

	norm, err := normalizeCell(raw, a.FieldType)
	if err != nil {
		p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
		return nil, err
	}
	v, filled, err := entry.CleanValue(a, entry.ValueInput{AttributeID: a.ID, Value: norm})
	if err != nil {
		p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
		return nil, err
	}
	if !filled {
		return nil, nil
	}
	return &plannedValue{attributeName: a.Name, value: v.Value}, nil
}

// buildNewValue validates a value against a new (not yet existing) attribute.
func buildNewValue(attrName string, ft schema.FieldType, raw string, rowNo int, name string, p *plan) (*plannedValue, error) {
	norm, err := normalizeCell(raw, ft)
	if err != nil {
		p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
		return nil, err
	}
	a := schema.Attribute{Name: attrName, FieldType: ft}
	v, filled, err := entry.CleanValue(a, entry.ValueInput{Value: norm})
	if err != nil {
		p.issues = append(p.issues, Issue{Row: rowNo, Message: fmt.Sprintf("„%s“: %v", name, err)})
		return nil, err
	}
	if !filled {
		return nil, nil
	}
	return &plannedValue{attributeName: attrName, value: v.Value}, nil
}

// execute writes the plan into the database in one transaction.
func (s *Service) execute(ctx context.Context, p *plan) error {
	return database.WithTx(ctx, s.db, func(tx *sql.Tx) error {
		sRepo := s.schema.WithTx(tx)
		eRepo := s.entries.WithTx(tx)

		typeID := make(map[string]int64, len(p.types)+len(p.newTypes))
		for _, t := range p.types {
			typeID[fold(t.Name)] = t.ID
		}
		for _, nt := range p.newTypes {
			t, err := sRepo.CreateType(ctx, nt)
			if err != nil {
				return err
			}
			typeID[fold(nt)] = t.ID
		}

		attrID := map[string]int64{}
		for _, t := range p.types {
			for _, a := range t.Attributes {
				attrID[fold(t.Name)+"\x00"+fold(a.Name)] = a.ID
			}
		}
		for _, na := range p.newAttrs {
			tid, ok := typeID[fold(na.typeName)]
			if !ok {
				return fmt.Errorf("Art %q nicht gefunden", na.typeName)
			}
			a, err := sRepo.CreateAttribute(ctx, tid, na.name, na.fieldType)
			if err != nil {
				return err
			}
			attrID[fold(na.typeName)+"\x00"+fold(na.name)] = a.ID
		}

		ts := time.Now().UTC().Format(time.RFC3339)
		for i := range p.rows {
			r := &p.rows[i]
			tid, ok := typeID[fold(r.typeName)]
			if !ok {
				return fmt.Errorf("Art %q nicht gefunden", r.typeName)
			}
			if r.action == "new" {
				in := entry.Input{
					Name:        r.name,
					Number:      r.number,
					Description: r.description,
					PlantTypeID: tid,
					Available:   r.available,
				}
				id, err := eRepo.Insert(ctx, in, ts)
				if err != nil {
					return err
				}
				r.entryID = id
			} else if r.setTexts {
				if err := eRepo.UpdateTexts(ctx, r.entryID, r.number, r.description, ts); err != nil {
					return err
				}
			}
			if len(r.values) == 0 {
				continue
			}
			values := make([]entry.ValueInput, 0, len(r.values))
			for _, pv := range r.values {
				aid, ok := attrID[fold(r.typeName)+"\x00"+fold(pv.attributeName)]
				if !ok {
					return fmt.Errorf("Spalte %q bei %q nicht gefunden", pv.attributeName, r.typeName)
				}
				values = append(values, entry.ValueInput{AttributeID: aid, Value: pv.value, OptionID: pv.optionID})
			}
			if err := eRepo.UpsertValues(ctx, r.entryID, values); err != nil {
				return err
			}
		}
		return nil
	})
}

func (p *plan) preview() Preview {
	prev := Preview{
		NewTypes:      []NewType{},
		NewAttributes: []NewAttribute{},
		Rows:          []RowPlan{},
		Issues:        p.issues,
	}
	for _, nt := range p.newTypes {
		prev.NewTypes = append(prev.NewTypes, NewType{Name: nt})
	}
	for _, na := range p.newAttrs {
		prev.NewAttributes = append(prev.NewAttributes, NewAttribute{Type: na.typeName, Name: na.name, FieldType: string(na.fieldType)})
	}
	for _, r := range p.rows {
		prev.Rows = append(prev.Rows, RowPlan{Row: r.row, Name: r.name, Number: r.number, TypeName: r.typeName, Action: r.action, Filled: len(r.values), EntryID: r.entryID})
		if r.action == "new" {
			prev.NewEntries++
		} else {
			prev.UpdatedEntries++
		}
	}
	return prev
}

func (p *plan) newCount() int {
	n := 0
	for _, r := range p.rows {
		if r.action == "new" {
			n++
		}
	}
	return n
}

func (p *plan) updateCount() int {
	n := 0
	for _, r := range p.rows {
		if r.action == "update" {
			n++
		}
	}
	return n
}
