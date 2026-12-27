package label

import (
	"context"
	"database/sql"
	"math"
	"reflect"
	"strings"
	"testing"

	"gemuese-db/internal/database"
	"gemuese-db/internal/schema"
)

// fixture is a service on a fresh in-memory database with two types. Both have
// a column "Farbe", only Tomate has "Wuchsform".
type fixture struct {
	svc    *Service
	schema *schema.Service
	db     *sql.DB

	tomate, kartoffel                        int64
	farbeTomate, farbeKartoffel, wuchsTomate int64
	format                                   int64 // 70 x 37 mm
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	ctx := context.Background()
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })

	schemaRepo := schema.NewRepository(db)
	f := fixture{svc: NewService(db, NewRepository(db), schemaRepo), schema: schema.NewService(db, schemaRepo), db: db}

	newType := func(name string) int64 {
		pt, err := f.schema.CreateType(ctx, name)
		if err != nil {
			t.Fatal(err)
		}
		return pt.ID
	}
	newColumn := func(typeID int64, name string) int64 {
		a, err := f.schema.CreateAttribute(ctx, typeID, name, schema.FieldText)
		if err != nil {
			t.Fatal(err)
		}
		return a.ID
	}
	f.tomate, f.kartoffel = newType("Tomate"), newType("Kartoffel")
	f.farbeTomate = newColumn(f.tomate, "Farbe")
	f.wuchsTomate = newColumn(f.tomate, "Wuchsform")
	f.farbeKartoffel = newColumn(f.kartoffel, "Farbe")

	formats, err := f.svc.ListSheetFormats(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, sf := range formats {
		if sf.LabelWidth == 70 {
			f.format = sf.ID
		}
	}
	if f.format == 0 {
		t.Fatal("starting format 70 x 37 mm missing")
	}
	return f
}

// field returns a valid field of the given kind.
func field(kind Kind, attributeIDs ...int64) FieldInput {
	if attributeIDs == nil {
		attributeIDs = []int64{}
	}
	return FieldInput{Kind: kind, AttributeIDs: attributeIDs, HideIfMissing: true, FontSize: 9, Align: AlignLeft, MaxLines: 1}
}

func textField(text string) FieldInput {
	f := field(KindText)
	f.Text = text
	return f
}

// input returns a valid template for both types.
func (f fixture) input() TemplateInput {
	farbe := field(KindAttribute, f.farbeTomate, f.farbeKartoffel)
	farbe.ShowLabel = true
	farbe.HideIfMissing = false
	return TemplateInput{
		Name:          "Klein",
		SheetFormatID: f.format,
		PlantTypeIDs:  []int64{f.kartoffel, f.tomate},
		Padding:       2,
		Image:         ImageSettings{Position: ImageLeft, Size: 25.5, HideIfMissing: false, SmallCount: 3, SmallSize: 8.5},
		Fields:        []FieldInput{field(KindName), farbe, textField("Ernte 2026")},
	}
}

func (f fixture) create(t *testing.T, in TemplateInput) Template {
	t.Helper()
	tpl, err := f.svc.CreateTemplate(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	return tpl
}

// fieldInputs strips the IDs, so stored fields can be compared with the input.
func fieldInputs(fields []Field) []FieldInput {
	out := []FieldInput{}
	for _, f := range fields {
		out = append(out, f.FieldInput)
	}
	return out
}

func wantError(t *testing.T, err error, part string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), part) {
		t.Errorf("got error %v, want one containing %q", err, part)
	}
}

func count(t *testing.T, db *sql.DB, table string) int {
	t.Helper()
	var n int
	if err := db.QueryRow("SELECT COUNT(*) FROM " + table).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// --- Sheet formats ---

func validFormat() SheetFormatInput {
	return SheetFormatInput{Name: "Eigenes", LabelWidth: 100, LabelHeight: 50, MarginTop: 10, MarginLeft: 5, MarginRight: 5, MarginBottom: 10, CutMarks: true}
}

func TestSheetFormatCRUD(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)

	in := validFormat()
	in.Name = "  Eigenes  "
	created, err := f.svc.CreateSheetFormat(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if created.SheetFormatInput != validFormat() || created.TemplateCount != 0 {
		t.Errorf("created: %+v", created)
	}

	_, err = f.svc.CreateSheetFormat(ctx, SheetFormatInput{Name: "EIGENES", LabelWidth: 10, LabelHeight: 10})
	wantError(t, err, "gibt es bereits")

	in = validFormat()
	in.GapX = 5
	updated, err := f.svc.UpdateSheetFormat(ctx, created.ID, in)
	if err != nil || updated.GapX != 5 {
		t.Errorf("update: %+v, %v", updated, err)
	}
	_, err = f.svc.UpdateSheetFormat(ctx, 999, in)
	wantError(t, err, "existiert nicht mehr")

	if err := f.svc.DeleteSheetFormat(ctx, created.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.svc.DeleteSheetFormat(ctx, created.ID); err != nil {
		t.Errorf("deleting twice should be fine: %v", err)
	}
	if n := count(t, f.db, "sheet_formats"); n != 3 {
		t.Errorf("got %d formats, want the 3 starting formats", n)
	}
}

func TestSheetFormatInUse(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	in := f.input()
	in.Padding = 10
	f.create(t, in)

	wantError(t, f.svc.DeleteSheetFormat(ctx, f.format), "1 Vorlage verwendet")
	in.Name = "Zweite"
	f.create(t, in)
	wantError(t, f.svc.DeleteSheetFormat(ctx, f.format), "2 Vorlagen verwendet")

	// The smaller label would have no room inside the 10 mm margins.
	small := SheetFormatInput{Name: "Mini", LabelWidth: 70, LabelHeight: 20}
	_, err := f.svc.UpdateSheetFormat(ctx, f.format, small)
	wantError(t, err, "zu klein für den Innenabstand")
}

func TestSheetFormatValidation(t *testing.T) {
	tests := []struct {
		name   string
		change func(*SheetFormatInput)
		want   string // empty = valid
	}{
		{"valid", func(*SheetFormatInput) {}, ""},
		{"portrait", func(in *SheetFormatInput) { in.LabelWidth = 40; in.LabelHeight = 80 }, ""},
		{"exactly the page", func(in *SheetFormatInput) {
			*in = SheetFormatInput{Name: "A4", LabelWidth: 210, LabelHeight: 297}
		}, ""},
		{"rounding within tolerance", func(in *SheetFormatInput) { in.LabelWidth = 200.01 }, ""},
		{"empty name", func(in *SheetFormatInput) { in.Name = "  " }, "nicht leer"},
		{"long name", func(in *SheetFormatInput) { in.Name = strings.Repeat("ä", 101) }, "höchstens 100"},
		{"not a number", func(in *SheetFormatInput) { in.GapX = math.NaN() }, "gültige Zahlen"},
		{"infinite", func(in *SheetFormatInput) { in.LabelWidth = math.Inf(1) }, "gültige Zahlen"},
		{"too small width", func(in *SheetFormatInput) { in.LabelWidth = 9.9 }, "mindestens 10 x 10 mm"},
		{"too small height", func(in *SheetFormatInput) { in.LabelHeight = 0 }, "mindestens 10 x 10 mm"},
		{"negative margin top", func(in *SheetFormatInput) { in.MarginTop = -1 }, "nicht negativ"},
		{"negative margin right", func(in *SheetFormatInput) { in.MarginRight = -1 }, "nicht negativ"},
		{"negative margin bottom", func(in *SheetFormatInput) { in.MarginBottom = -1 }, "nicht negativ"},
		{"negative gap", func(in *SheetFormatInput) { in.GapY = -1 }, "nicht negativ"},
		{"too wide", func(in *SheetFormatInput) { in.MarginLeft = 100; in.MarginRight = 15 }, "215 mm von 210 mm Breite"},
		{"too high", func(in *SheetFormatInput) { in.MarginTop = 200; in.MarginBottom = 50 }, "300 mm von 297 mm Höhe"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := validFormat()
			tt.change(&in)
			_, err := cleanFormat(in)
			if tt.want == "" {
				if err != nil {
					t.Errorf("unexpected error: %v", err)
				}
				return
			}
			wantError(t, err, tt.want)
		})
	}
}

// --- Templates ---

func TestCreateAndUpdateTemplate(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	in := f.input()
	created := f.create(t, in)

	if created.Name != "Klein" || created.AppliesToAll || created.Padding != 2 || created.SheetFormatID != f.format {
		t.Errorf("base data: %+v", created)
	}
	if created.Image != in.Image {
		t.Errorf("image: got %+v, want %+v", created.Image, in.Image)
	}
	// Types come back sorted by name.
	if want := []int64{f.kartoffel, f.tomate}; !reflect.DeepEqual(created.PlantTypeIDs, want) {
		t.Errorf("types: got %v, want %v", created.PlantTypeIDs, want)
	}
	if got := fieldInputs(created.Fields); !reflect.DeepEqual(got, in.Fields) {
		t.Errorf("fields:\n got %+v\nwant %+v", got, in.Fields)
	}

	// Reorder, drop a field and change the scope to all types.
	in.Name = "Groß"
	in.AppliesToAll = true
	in.Image = ImageSettings{Position: ImageRight, Size: 30, HideIfMissing: true, SmallCount: 5, SmallSize: 30}
	in.Fields = []FieldInput{in.Fields[1], in.Fields[0]}
	updated, err := f.svc.UpdateTemplate(ctx, created.ID, in)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Name != "Groß" || !updated.AppliesToAll || len(updated.PlantTypeIDs) != 0 {
		t.Errorf("updated: %+v", updated)
	}
	if updated.Image != in.Image {
		t.Errorf("image: got %+v, want %+v", updated.Image, in.Image)
	}
	if got := fieldInputs(updated.Fields); !reflect.DeepEqual(got, in.Fields) {
		t.Errorf("fields:\n got %+v\nwant %+v", got, in.Fields)
	}
	if n := count(t, f.db, "label_template_fields"); n != 2 {
		t.Errorf("got %d field rows, want 2", n)
	}

	_, err = f.svc.UpdateTemplate(ctx, 999, in)
	wantError(t, err, "existiert nicht mehr")
	_, err = f.svc.GetTemplate(ctx, 999)
	wantError(t, err, "existiert nicht mehr")

	in.Name = "GROß"
	_, err = f.svc.CreateTemplate(ctx, in)
	wantError(t, err, "gibt es bereits")
}

func TestListTemplatesIsNeverNil(t *testing.T) {
	f := newFixture(t)
	list, err := f.svc.ListTemplates(context.Background())
	if err != nil || list == nil || len(list) != 0 {
		t.Errorf("got %v (%v), want an empty list", list, err)
	}
}

// interleavedDB runs hook before the second query, like another call that
// writes while the templates are being read.
type interleavedDB struct {
	database.DBTX
	queries int
	hook    func()
}

func (d *interleavedDB) QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	d.queries++
	if d.queries == 2 {
		d.hook()
	}
	return d.DBTX.QueryContext(ctx, query, args...)
}

// Rows of a template created between the queries must not cause a panic or end
// up in another template.
func TestTemplatesSkipsUnknownTemplates(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	createDefault := func(name string) {
		in := f.input()
		in.Name = name
		tpl := f.create(t, in)
		if err := f.svc.SetDefaultTemplate(ctx, f.tomate, &tpl.ID); err != nil {
			t.Fatal(err)
		}
	}
	read := func(name string) []Template {
		t.Helper()
		db := &interleavedDB{DBTX: f.db, hook: func() { createDefault(name) }}
		list, err := NewRepository(db).Templates(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return list
	}

	if list := read("Erste"); len(list) != 0 {
		t.Errorf("got %+v, want an empty list", list)
	}
	list := read("Zweite")
	if len(list) != 1 || len(list[0].Fields) != 3 || len(list[0].PlantTypeIDs) != 2 || len(list[0].DefaultForTypeIDs) != 0 {
		t.Errorf("got %+v, want only the content of the first template", list)
	}
}

// Lists read while templates are created and deleted are always complete.
func TestListTemplatesDuringWrites(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	f.create(t, f.input())

	done := make(chan error, 1)
	go func() {
		in := f.input()
		in.Name = "Andere"
		for range 100 {
			tpl, err := f.svc.CreateTemplate(ctx, in)
			if err == nil {
				err = f.svc.DeleteTemplate(ctx, tpl.ID)
			}
			if err != nil {
				done <- err
				return
			}
		}
		done <- nil
	}()

	for {
		select {
		case err := <-done:
			if err != nil {
				t.Fatal(err)
			}
			return
		default:
		}
		list, err := f.svc.ListTemplates(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, tpl := range list {
			if len(tpl.Fields) != 3 || len(tpl.PlantTypeIDs) != 2 {
				t.Fatalf("incomplete template: %+v", tpl)
			}
		}
	}
}

func TestTemplateValidation(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)

	tests := []struct {
		name   string
		change func(*TemplateInput)
		want   string
	}{
		{"empty name", func(in *TemplateInput) { in.Name = " " }, "nicht leer"},
		{"unknown format", func(in *TemplateInput) { in.SheetFormatID = 999 }, "Bogenformat wählen"},
		{"negative padding", func(in *TemplateInput) { in.Padding = -1 }, "nicht negativ"},
		{"padding fills the label", func(in *TemplateInput) { in.Padding = 18.5 }, "keinen Platz"},
		{"unknown image position", func(in *TemplateInput) { in.Image.Position = "bottom" }, "Position für das Bild"},
		{"image too small", func(in *TemplateInput) { in.Image.Size = 4 }, "zwischen 5 und 200 mm"},
		{"image size not a number", func(in *TemplateInput) { in.Image.Size = math.NaN() }, "zwischen 5 und 200 mm"},
		{"negative small count", func(in *TemplateInput) { in.Image.SmallCount = -1 }, "höchstens 5 kleine Bilder"},
		{"too many small images", func(in *TemplateInput) { in.Image.SmallCount = 6 }, "höchstens 5 kleine Bilder"},
		{"small image too small", func(in *TemplateInput) { in.Image.SmallCount = 1; in.Image.SmallSize = 3.9 }, "zwischen 4 und 30 mm"},
		{"small image too large", func(in *TemplateInput) { in.Image.SmallCount = 1; in.Image.SmallSize = 30.1 }, "zwischen 4 und 30 mm"},
		{"small image size not a number", func(in *TemplateInput) { in.Image.SmallCount = 1; in.Image.SmallSize = math.NaN() }, "zwischen 4 und 30 mm"},
		{"no type", func(in *TemplateInput) { in.PlantTypeIDs = nil }, "mindestens eine Art"},
		{"unknown type", func(in *TemplateInput) { in.PlantTypeIDs = []int64{999} }, "existiert nicht mehr"},
		{"no fields", func(in *TemplateInput) { in.Fields = nil }, "mindestens ein Feld"},
		{"too many fields", func(in *TemplateInput) {
			in.Fields = nil
			for range 31 {
				in.Fields = append(in.Fields, textField("x"))
			}
		}, "höchstens 30 Felder"},
		{"unknown kind", func(in *TemplateInput) { in.Fields[0].Kind = "image" }, "unbekanntes Feld"},
		{"fixed field twice", func(in *TemplateInput) { in.Fields = append(in.Fields, field(KindName)) }, "nur einmal"},
		{"empty text", func(in *TemplateInput) { in.Fields[2].Text = "  " }, "Text ist leer"},
		{"long text", func(in *TemplateInput) { in.Fields[2].Text = strings.Repeat("ä", 201) }, "höchstens 200"},
		{"no column", func(in *TemplateInput) { in.Fields[1].AttributeIDs = nil }, "existiert nicht mehr"},
		{"unknown column", func(in *TemplateInput) { in.Fields[1].AttributeIDs = []int64{999} }, "passt nicht zu den gewählten Arten"},
		{"column outside the scope", func(in *TemplateInput) { in.PlantTypeIDs = []int64{f.tomate} }, "passt nicht zu den gewählten Arten"},
		{"two columns of one type", func(in *TemplateInput) { in.Fields[1].AttributeIDs = []int64{f.farbeTomate, f.wuchsTomate} }, "mehrfach zugeordnet"},
		{"column in two fields", func(in *TemplateInput) { in.Fields = append(in.Fields, field(KindAttribute, f.farbeTomate)) }, "mehrfach zugeordnet"},
		{"font too small", func(in *TemplateInput) { in.Fields[0].FontSize = 3 }, "Schriftgröße"},
		{"font not a number", func(in *TemplateInput) { in.Fields[0].FontSize = math.NaN() }, "Schriftgröße"},
		{"unknown alignment", func(in *TemplateInput) { in.Fields[0].Align = "justify" }, "Ausrichtung"},
		{"no lines", func(in *TemplateInput) { in.Fields[0].MaxLines = 0 }, "Zeilenzahl"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := f.input()
			tt.change(&in)
			_, err := f.svc.CreateTemplate(ctx, in)
			wantError(t, err, tt.want)
		})
	}
	if n := count(t, f.db, "label_templates"); n != 0 {
		t.Errorf("%d templates were saved despite errors", n)
	}
}

func TestTemplateNormalization(t *testing.T) {
	f := newFixture(t)
	in := f.input()
	in.AppliesToAll = true // the listed types no longer matter
	in.Fields[0].HideIfMissing = false
	in.Fields[0].Text = "leftover"
	in.Fields[0].AttributeIDs = []int64{f.farbeTomate}
	in.Fields[2].ShowLabel = true
	in.Image = ImageSettings{Position: ImageNone, Size: -1, SmallCount: 4, SmallSize: 99}
	got := f.create(t, in)

	if want := (ImageSettings{Position: ImageNone, Size: 20, HideIfMissing: true, SmallCount: 0, SmallSize: 8}); got.Image != want {
		t.Errorf("image without a position: got %+v, want %+v", got.Image, want)
	}

	// SmallCount 0 resets SmallSize to the default even with a cover position.
	in.Name = "Ohne kleine Bilder"
	in.Image = ImageSettings{Position: ImageLeft, Size: 20, HideIfMissing: true, SmallCount: 0, SmallSize: 99}
	gotNoSmall := f.create(t, in)
	if want := (ImageSettings{Position: ImageLeft, Size: 20, HideIfMissing: true, SmallCount: 0, SmallSize: 8}); gotNoSmall.Image != want {
		t.Errorf("image with smallCount 0: got %+v, want %+v", gotNoSmall.Image, want)
	}

	if len(got.PlantTypeIDs) != 0 {
		t.Errorf("types stored for a template applying to all: %v", got.PlantTypeIDs)
	}
	name := got.Fields[0]
	if !name.HideIfMissing || name.Text != "" || len(name.AttributeIDs) != 0 {
		t.Errorf("name field not normalized: %+v", name)
	}
	if got.Fields[2].ShowLabel {
		t.Error("a fixed text has no field name to show")
	}
}

// A failing update must leave the old content untouched.
func TestUpdateTemplateRollsBack(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	f.create(t, f.input())
	other := f.input()
	other.Name = "Andere"
	before := f.create(t, other)

	// Fails late: base data is written, then inserting the fields is rejected.
	if _, err := f.db.Exec(`CREATE TRIGGER fail_text BEFORE INSERT ON label_template_fields
WHEN NEW.text = 'kaputt' BEGIN SELECT RAISE(ABORT, 'simulated'); END`); err != nil {
		t.Fatal(err)
	}
	other.Name = "Neu"
	other.Fields = []FieldInput{field(KindNumber), textField("kaputt")}
	_, err := f.svc.UpdateTemplate(ctx, before.ID, other)
	wantError(t, err, "simulated")

	other.Name = "Klein" // taken by the first template
	other.Fields = []FieldInput{field(KindNumber)}
	_, err = f.svc.UpdateTemplate(ctx, before.ID, other)
	wantError(t, err, "gibt es bereits")

	after, err := f.svc.GetTemplate(ctx, before.ID)
	if err != nil || !reflect.DeepEqual(after, before) {
		t.Errorf("template changed:\n got %+v\nwant %+v (%v)", after, before, err)
	}
}

func TestDuplicateTemplate(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	orig := f.create(t, f.input())
	if err := f.svc.SetDefaultTemplate(ctx, f.tomate, &orig.ID); err != nil {
		t.Fatal(err)
	}

	for _, want := range []string{"Klein (Kopie)", "Klein (Kopie 2)"} {
		c, err := f.svc.DuplicateTemplate(ctx, orig.ID)
		if err != nil {
			t.Fatal(err)
		}
		if c.Name != want || c.ID == orig.ID || len(c.DefaultForTypeIDs) != 0 {
			t.Errorf("copy: %+v, want name %q and no default", c, want)
		}
		if !reflect.DeepEqual(fieldInputs(c.Fields), fieldInputs(orig.Fields)) || !reflect.DeepEqual(c.PlantTypeIDs, orig.PlantTypeIDs) || c.Image != orig.Image {
			t.Errorf("content differs: %+v", c)
		}
	}

	in := f.input()
	in.Name = strings.Repeat("ä", 100)
	long := f.create(t, in)
	c, err := f.svc.DuplicateTemplate(ctx, long.ID)
	if err != nil || len([]rune(c.Name)) != 100 || !strings.HasSuffix(c.Name, " (Kopie)") {
		t.Errorf("long name: %q (%v)", c.Name, err)
	}
	_, err = f.svc.DuplicateTemplate(ctx, 999)
	wantError(t, err, "existiert nicht mehr")
}

func TestDefaultTemplate(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	in := f.input()
	in.PlantTypeIDs = []int64{f.tomate}
	in.Fields = []FieldInput{field(KindName)}
	tpl := f.create(t, in)

	defaults := func() []int64 {
		t.Helper()
		got, err := f.svc.GetTemplate(ctx, tpl.ID)
		if err != nil {
			t.Fatal(err)
		}
		return got.DefaultForTypeIDs
	}

	wantError(t, f.svc.SetDefaultTemplate(ctx, f.kartoffel, &tpl.ID), "gilt nicht für diese Art")
	missing := int64(999)
	wantError(t, f.svc.SetDefaultTemplate(ctx, f.tomate, &missing), "Vorlage existiert nicht mehr")
	wantError(t, f.svc.SetDefaultTemplate(ctx, 999, nil), "Art existiert nicht mehr")

	if err := f.svc.SetDefaultTemplate(ctx, f.tomate, &tpl.ID); err != nil {
		t.Fatal(err)
	}
	if got := defaults(); !reflect.DeepEqual(got, []int64{f.tomate}) {
		t.Errorf("defaults: %v", got)
	}
	if err := f.svc.SetDefaultTemplate(ctx, f.tomate, nil); err != nil {
		t.Fatal(err)
	}
	if got := defaults(); len(got) != 0 {
		t.Errorf("defaults after clearing: %v", got)
	}

	// Deleting the template clears the default; deleting twice is fine.
	if err := f.svc.SetDefaultTemplate(ctx, f.tomate, &tpl.ID); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := f.svc.DeleteTemplate(ctx, tpl.ID); err != nil {
			t.Fatal(err)
		}
	}
	var n int
	f.db.QueryRow("SELECT COUNT(*) FROM plant_types WHERE default_label_template_id IS NOT NULL").Scan(&n)
	if n != 0 {
		t.Errorf("%d types still have a default", n)
	}
}

// Types that drop out of the scope lose the template as default, others keep it.
func TestShrinkingScopeClearsDefaults(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	in := f.input()
	in.AppliesToAll = true
	in.Fields = []FieldInput{field(KindName)}
	tpl := f.create(t, in)
	for _, id := range []int64{f.tomate, f.kartoffel} {
		if err := f.svc.SetDefaultTemplate(ctx, id, &tpl.ID); err != nil {
			t.Fatal(err)
		}
	}

	// Still applies to all: nothing changes.
	got, err := f.svc.UpdateTemplate(ctx, tpl.ID, in)
	if err != nil || len(got.DefaultForTypeIDs) != 2 {
		t.Errorf("defaults: %v (%v), want both types", got.DefaultForTypeIDs, err)
	}

	in.AppliesToAll = false
	in.PlantTypeIDs = []int64{f.tomate}
	got, err = f.svc.UpdateTemplate(ctx, tpl.ID, in)
	if err != nil || !reflect.DeepEqual(got.DefaultForTypeIDs, []int64{f.tomate}) {
		t.Errorf("defaults: %v (%v), want only Tomate", got.DefaultForTypeIDs, err)
	}
}

// Deleting types and columns in the schema keeps the templates usable.
func TestDeletedTypesAndColumns(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t)
	tpl := f.create(t, f.input())

	if err := f.schema.DeleteAttribute(ctx, f.farbeTomate); err != nil {
		t.Fatal(err)
	}
	got, err := f.svc.GetTemplate(ctx, tpl.ID)
	if err != nil || !reflect.DeepEqual(got.Fields[1].AttributeIDs, []int64{f.farbeKartoffel}) {
		t.Errorf("links after deleting a column: %+v (%v)", got.Fields[1], err)
	}

	for _, id := range []int64{f.kartoffel, f.tomate} {
		if err := f.schema.DeleteType(ctx, id); err != nil {
			t.Fatal(err)
		}
	}
	got, err = f.svc.GetTemplate(ctx, tpl.ID)
	if err != nil {
		t.Fatal(err)
	}
	// The template must not suddenly apply to every type.
	if got.AppliesToAll || len(got.PlantTypeIDs) != 0 {
		t.Errorf("scope after deleting all types: %+v", got)
	}
	// The field stays without a column, so the builder can point it out.
	if len(got.Fields) != 3 || got.Fields[1].AttributeIDs == nil || len(got.Fields[1].AttributeIDs) != 0 {
		t.Errorf("fields: %+v", got.Fields)
	}
}
