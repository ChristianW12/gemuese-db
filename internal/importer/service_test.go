package importer

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/schema"
)

func TestDetectType(t *testing.T) {
	cases := []struct {
		in   []string
		want string
	}{
		{[]string{"12", "3,5"}, "number"},
		{[]string{"ja", "nein"}, "boolean"},
		{[]string{"yes", "no"}, "boolean"},
		{[]string{"2026-12-01", "2025-01-02"}, "date"},
		{[]string{"12.03.2026", "1.4.2025"}, "date"},
		{[]string{"rot", "blau"}, "text"},
		{[]string{""}, "empty"},
		{[]string{"1", "0"}, "number"}, // ambiguous, defaults to number
	}
	for _, c := range cases {
		if got := detectType(c.in); got != c.want {
			t.Errorf("detectType(%v) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestNormalizeCell(t *testing.T) {
	if got, err := normalizeCell("Ja", schema.FieldBoolean); err != nil || got != "1" {
		t.Errorf("normalizeCell(Ja, boolean) = %q, %v; want 1", got, err)
	}
	if got, err := normalizeCell("12.03.2026", schema.FieldDate); err != nil || got != "2026-03-12" {
		t.Errorf("normalizeCell(12.03.2026, date) = %q, %v; want 2026-03-12", got, err)
	}
	if _, err := normalizeCell("vielleicht", schema.FieldBoolean); err == nil {
		t.Error("normalizeCell(vielleicht, boolean) expected an error")
	}
}

func TestAnalyze(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "import.csv")
	// The blank row and the column without a header and values are ignored.
	csv := "Art;Name;Nummer;Beschreibung;Farbe;;Ertrag\nTomate;A;;;Rot;;12\n;;;;;;\nKartoffel;B;K-1;Mehlig;Gelb;;3,5\n"
	if err := os.WriteFile(path, []byte(csv), 0o644); err != nil {
		t.Fatal(err)
	}

	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	svc := NewService(db, "", schema.NewRepository(db), entry.NewRepository(db))

	a, err := svc.Analyze(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	if a.RowCount != 2 {
		t.Errorf("RowCount = %d, want 2", a.RowCount)
	}
	if len(a.Columns) != 2 {
		t.Fatalf("columns = %+v, want Farbe and Ertrag", a.Columns)
	}
	if c := a.Columns[0]; c.Header != "Farbe" || c.Index != 4 || c.Detected != "text" {
		t.Errorf("first column = %+v, want Farbe/4/text", c)
	}
	if c := a.Columns[1]; c.Header != "Ertrag" || c.Index != 6 || c.Detected != "number" {
		t.Errorf("second column = %+v, want Ertrag/6/number", c)
	}
}

func TestPreviewAndApply(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "gemuese.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	ctx := context.Background()
	sRepo := schema.NewRepository(db)
	eRepo := entry.NewRepository(db)

	tomate, err := sRepo.CreateType(ctx, "Tomate")
	if err != nil {
		t.Fatal(err)
	}
	farbe, err := sRepo.CreateAttribute(ctx, tomate.ID, "Farbe", schema.FieldSelect)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := sRepo.CreateOption(ctx, farbe.ID, "Rot"); err != nil {
		t.Fatal(err)
	}
	if _, err := sRepo.CreateOption(ctx, farbe.ID, "Gelb"); err != nil {
		t.Fatal(err)
	}
	ts := "2026-12-29T00:00:00Z"
	if _, err := eRepo.Insert(ctx, entry.Input{Name: "Tomate 1", Description: "Alt", PlantTypeID: tomate.ID, Available: true}, ts); err != nil {
		t.Fatal(err)
	}

	csvPath := filepath.Join(dir, "import.csv")
	csv := "Art;Name;Nummer;Beschreibung;Farbe;Kochtyp\nTomate;Tomate 1;T-01;;Rot;12,5\nTomate;Tomate 2;;Sehr robust;Gelb;3\n"
	if err := os.WriteFile(csvPath, []byte(csv), 0o644); err != nil {
		t.Fatal(err)
	}

	svc := NewService(db, dbPath, sRepo, eRepo)
	mapping := Mapping{
		AvailableColumn: -1,
		Attributes: []AttributeColumn{
			{Column: 4, FieldType: "text"},   // existing select "Farbe"
			{Column: 5, FieldType: "number"}, // new "Kochtyp"
		},
	}

	prev, err := svc.Preview(ctx, csvPath, mapping)
	if err != nil {
		t.Fatal(err)
	}
	if prev.NewEntries != 1 || prev.UpdatedEntries != 1 {
		t.Errorf("preview counts new=%d update=%d, want 1/1", prev.NewEntries, prev.UpdatedEntries)
	}
	if len(prev.NewAttributes) != 1 || prev.NewAttributes[0].Name != "Kochtyp" || prev.NewAttributes[0].FieldType != "number" {
		t.Errorf("NewAttributes = %+v, want one Kochtyp/number", prev.NewAttributes)
	}
	if len(prev.Issues) != 0 {
		t.Errorf("issues = %+v, want none", prev.Issues)
	}

	res, err := svc.Apply(ctx, csvPath, mapping)
	if err != nil {
		t.Fatal(err)
	}
	if res.NewEntries != 1 || res.UpdatedEntries != 1 || res.NewAttributes != 1 {
		t.Errorf("result = %+v", res)
	}
	if res.BackupPath == "" {
		t.Error("expected a backup path")
	}

	// Tomate 1 was updated with Farbe=Rot and the new number attribute Kochtyp=12.5.
	ids, err := eRepo.IDsByName(ctx, "Tomate 1")
	if err != nil || len(ids) != 1 {
		t.Fatalf("Tomate 1 ids = %v, err %v", ids, err)
	}
	e, err := eRepo.Get(ctx, ids[0])
	if err != nil {
		t.Fatal(err)
	}
	if e.Number != "T-01" {
		t.Errorf("Number = %q, want T-01", e.Number)
	}
	if e.Description != "Alt" {
		t.Errorf("Description = %q, an empty cell must keep it", e.Description)
	}
	values := map[string]string{}
	for _, a := range e.Attributes {
		if a.Value != "" || a.OptionID != nil {
			values[a.Name] = a.Value
		}
	}
	if values["Farbe"] != "Rot" {
		t.Errorf("Farbe = %q, want Rot", values["Farbe"])
	}
	if values["Kochtyp"] != "12.5" {
		t.Errorf("Kochtyp = %q, want 12.5", values["Kochtyp"])
	}

	// Tomate 2 was created.
	ids, err = eRepo.IDsByName(ctx, "Tomate 2")
	if err != nil || len(ids) != 1 {
		t.Fatalf("Tomate 2 ids = %v, err %v", ids, err)
	}
	if e, err = eRepo.Get(ctx, ids[0]); err != nil || e.Description != "Sehr robust" {
		t.Errorf("Tomate 2 description = %q, err %v", e.Description, err)
	}

	// A filled description replaces the stored one and keeps the number. A row
	// that changes nothing is left out. Backups are named by the second, so the
	// first one has to go.
	if err := os.Remove(res.BackupPath); err != nil {
		t.Fatal(err)
	}
	csv = "Art;Name;Nummer;Beschreibung\nTomate;Tomate 1;;Neu\nTomate;Tomate 2;;Sehr robust\n"
	if err := os.WriteFile(csvPath, []byte(csv), 0o644); err != nil {
		t.Fatal(err)
	}
	if res, err = svc.Apply(ctx, csvPath, Mapping{AvailableColumn: -1}); err != nil || res.UpdatedEntries != 1 {
		t.Fatalf("result = %+v, err %v, want one update", res, err)
	}
	ids, err = eRepo.IDsByName(ctx, "Tomate 1")
	if err != nil {
		t.Fatal(err)
	}
	if e, err = eRepo.Get(ctx, ids[0]); err != nil || e.Description != "Neu" || e.Number != "T-01" {
		t.Errorf("Tomate 1 = %q/%q, err %v, want T-01/Neu", e.Number, e.Description, err)
	}
}

func TestPreviewSkipsAmbiguous(t *testing.T) {
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	ctx := context.Background()
	sRepo := schema.NewRepository(db)
	eRepo := entry.NewRepository(db)

	tomate, err := sRepo.CreateType(ctx, "Tomate")
	if err != nil {
		t.Fatal(err)
	}
	ts := "2026-12-29T00:00:00Z"
	for _, in := range []entry.Input{
		{Name: "Doppelt"},
		{Name: "Doppelt"},
		{Name: "Andere", Number: "A-1"},
	} {
		in.PlantTypeID, in.Available = tomate.ID, true
		if _, err := eRepo.Insert(ctx, in, ts); err != nil {
			t.Fatal(err)
		}
	}

	dir := t.TempDir()
	csvPath := filepath.Join(dir, "import.csv")
	// The number belongs to an entry with another name and must not match it.
	if err := os.WriteFile(csvPath, []byte("Art;Name;Nummer;Beschreibung\nTomate;Doppelt;A-1;\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	svc := NewService(db, "", sRepo, eRepo)
	mapping := Mapping{AvailableColumn: -1}

	prev, err := svc.Preview(ctx, csvPath, mapping)
	if err != nil {
		t.Fatal(err)
	}
	if prev.NewEntries != 0 || prev.UpdatedEntries != 0 {
		t.Errorf("counts new=%d update=%d, want 0/0", prev.NewEntries, prev.UpdatedEntries)
	}
	if len(prev.Issues) != 1 {
		t.Fatalf("issues = %+v, want one", prev.Issues)
	}
}
