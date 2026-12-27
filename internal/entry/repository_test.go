package entry

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gemuese-db/internal/database"
	"gemuese-db/internal/image"
	"gemuese-db/internal/schema"
)

// fixture bundles everything a test needs.
type fixture struct {
	ctx     context.Context
	db      *sql.DB
	svc     *Service
	images  *image.Service
	schema  *schema.Service
	storage *image.Storage
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })

	st := image.NewStorage(t.TempDir())
	imgRepo := image.NewRepository(db)
	schemaRepo := schema.NewRepository(db)
	return fixture{
		ctx:     context.Background(),
		db:      db,
		svc:     NewService(db, NewRepository(db), schemaRepo, imgRepo, st),
		images:  image.NewService(imgRepo, st),
		schema:  schema.NewService(db, schemaRepo),
		storage: st,
	}
}

// newType creates a plant type and fails the test on error.
func (f fixture) newType(t *testing.T, name string) schema.PlantType {
	t.Helper()
	pt, err := f.schema.CreateType(f.ctx, name)
	if err != nil {
		t.Fatal(err)
	}
	return pt
}

// newAttr creates an attribute and fails the test on error.
func (f fixture) newAttr(t *testing.T, typeID int64, name string, ft schema.FieldType) schema.Attribute {
	t.Helper()
	a, err := f.schema.CreateAttribute(f.ctx, typeID, name, ft)
	if err != nil {
		t.Fatal(err)
	}
	return a
}

// newOption creates an option and fails the test on error.
func (f fixture) newOption(t *testing.T, attrID int64, name string) schema.Option {
	t.Helper()
	o, err := f.schema.CreateOption(f.ctx, attrID, name)
	if err != nil {
		t.Fatal(err)
	}
	return o
}

// importImages creates n fake image files and imports them.
func (f fixture) importImages(t *testing.T, n int) []int64 {
	t.Helper()
	dir := t.TempDir()
	var paths []string
	for i := 0; i < n; i++ {
		p := filepath.Join(dir, string(rune('a'+i))+".jpg")
		if err := os.WriteFile(p, []byte("img"), 0o644); err != nil {
			t.Fatal(err)
		}
		paths = append(paths, p)
	}
	res, err := f.images.Import(f.ctx, paths)
	if err != nil || len(res.Errors) > 0 {
		t.Fatalf("import: %v %v", err, res.Errors)
	}
	ids := make([]int64, len(res.Images))
	for i, img := range res.Images {
		ids[i] = img.ID
	}
	return ids
}

// values returns attribute name -> value of an entry.
func values(attrs []AttributeValue) map[string]string {
	m := map[string]string{}
	for _, a := range attrs {
		m[a.Name] = a.Value
	}
	return m
}

func TestCreateWithAttributesAndImages(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	height := f.newAttr(t, tomato.ID, "Höhe", schema.FieldNumber)
	f.newAttr(t, tomato.ID, "Notiz", schema.FieldText)
	red := f.newOption(t, color.ID, "Rot")
	ids := f.importImages(t, 2)

	e, err := f.svc.Create(f.ctx, Input{
		Name:        " Ochsenherz ",
		PlantTypeID: tomato.ID,
		Values: []ValueInput{
			{AttributeID: color.ID, OptionID: &red.ID},
			{AttributeID: height.ID, Value: " 12,5 "},
		},
		ImageIDs: ids,
	})
	if err != nil {
		t.Fatal(err)
	}

	if e.Name != "Ochsenherz" || e.PlantType.Name != "Tomate" {
		t.Errorf("got name %q, type %+v", e.Name, e.PlantType)
	}
	// The detail lists all attributes of the type, also the empty "Notiz".
	if len(e.Attributes) != 3 {
		t.Fatalf("got %d attributes, want 3", len(e.Attributes))
	}
	want := map[string]string{"Farbe": "Rot", "Höhe": "12.5", "Notiz": ""}
	for k, v := range want {
		if values(e.Attributes)[k] != v {
			t.Errorf("%s: got %q, want %q", k, values(e.Attributes)[k], v)
		}
	}
	if e.Attributes[0].OptionID == nil || *e.Attributes[0].OptionID != red.ID {
		t.Errorf("select value should carry the option id: %+v", e.Attributes[0])
	}
	if len(e.Images) != 2 || !e.Images[0].IsCover || e.Images[0].ID != ids[0] {
		t.Errorf("first image should be the cover: %+v", e.Images)
	}

	// Empty fields are not stored.
	var n int
	f.db.QueryRow("SELECT COUNT(*) FROM entry_attribute_values").Scan(&n)
	if n != 2 {
		t.Errorf("got %d stored values, want 2", n)
	}
}

func TestCreateRequiresNameAndType(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	if _, err := f.svc.Create(f.ctx, Input{Name: "  ", PlantTypeID: tomato.ID}); err == nil {
		t.Error("expected an error for an empty name")
	}
	if _, err := f.svc.Create(f.ctx, Input{Name: "Ochsenherz"}); err == nil {
		t.Error("expected an error for a missing type")
	}
	if _, err := f.svc.Create(f.ctx, Input{Name: "Ochsenherz", PlantTypeID: 999}); err == nil {
		t.Error("expected an error for an unknown type")
	}
}

func TestValueValidation(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	potato := f.newType(t, "Kartoffel")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	shape := f.newAttr(t, tomato.ID, "Form", schema.FieldSelect)
	round := f.newOption(t, shape.ID, "rund")
	num := f.newAttr(t, tomato.ID, "Höhe", schema.FieldNumber)
	date := f.newAttr(t, tomato.ID, "Aussaat", schema.FieldDate)
	flag := f.newAttr(t, tomato.ID, "Veredelt", schema.FieldBoolean)
	cook := f.newAttr(t, potato.ID, "Kochtyp", schema.FieldText)

	bad := map[string]ValueInput{
		"number":            {AttributeID: num.ID, Value: "zwölf"},
		"date":              {AttributeID: date.ID, Value: "31.12.2026"},
		"boolean":           {AttributeID: flag.ID, Value: "ja"},
		"option of another": {AttributeID: color.ID, OptionID: &round.ID},
		"attribute of type": {AttributeID: cook.ID, Value: "festkochend"},
	}
	for name, v := range bad {
		_, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID, Values: []ValueInput{v}})
		if err == nil {
			t.Errorf("%s: expected a validation error", name)
		}
	}

	dup := []ValueInput{{AttributeID: num.ID, Value: "1"}, {AttributeID: num.ID, Value: "2"}}
	if _, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID, Values: dup}); err == nil {
		t.Error("duplicate attribute values should be rejected")
	}

	ok := []ValueInput{
		{AttributeID: date.ID, Value: "2026-03-15"},
		{AttributeID: flag.ID, Value: "0"},
		{AttributeID: color.ID}, // empty select
	}
	e, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID, Values: ok})
	if err != nil {
		t.Fatal(err)
	}
	got := values(e.Attributes)
	if got["Aussaat"] != "2026-03-15" || got["Veredelt"] != "0" || got["Farbe"] != "" {
		t.Errorf("unexpected values: %v", got)
	}
}

func TestTypeChangeRemovesOldValues(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	potato := f.newType(t, "Kartoffel")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	red := f.newOption(t, color.ID, "Rot")
	cook := f.newAttr(t, potato.ID, "Kochtyp", schema.FieldText)

	e, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID,
		Values: []ValueInput{{AttributeID: color.ID, OptionID: &red.ID}}})
	if err != nil {
		t.Fatal(err)
	}

	e, err = f.svc.Update(f.ctx, e.ID, Input{Name: "x", PlantTypeID: potato.ID,
		Values: []ValueInput{{AttributeID: cook.ID, Value: "festkochend"}}})
	if err != nil {
		t.Fatal(err)
	}
	if e.PlantType.Name != "Kartoffel" || len(e.Attributes) != 1 || e.Attributes[0].Value != "festkochend" {
		t.Errorf("unexpected entry after type change: %+v", e)
	}

	var n int
	f.db.QueryRow("SELECT COUNT(*) FROM entry_attribute_values WHERE attribute_id = ?", color.ID).Scan(&n)
	if n != 0 {
		t.Errorf("values of the old type remain: %d", n)
	}
}

func TestUpdateClearsValue(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	note := f.newAttr(t, tomato.ID, "Notiz", schema.FieldText)

	e, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID,
		Values: []ValueInput{{AttributeID: note.ID, Value: "lecker"}}})
	if err != nil {
		t.Fatal(err)
	}
	e, err = f.svc.Update(f.ctx, e.ID, Input{Name: "x", PlantTypeID: tomato.ID,
		Values: []ValueInput{{AttributeID: note.ID, Value: "  "}}})
	if err != nil {
		t.Fatal(err)
	}
	if e.Attributes[0].Value != "" {
		t.Errorf("value should be cleared, got %q", e.Attributes[0].Value)
	}
}

func TestNewAttributeIsEmptyInDetail(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	e, err := f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID})
	if err != nil {
		t.Fatal(err)
	}

	f.newAttr(t, tomato.ID, "Wuchshöhe", schema.FieldNumber)

	e, err = f.svc.Get(f.ctx, e.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(e.Attributes) != 1 || e.Attributes[0].Name != "Wuchshöhe" || e.Attributes[0].Value != "" {
		t.Errorf("new attribute should appear empty: %+v", e.Attributes)
	}
}

func TestUpdateChangesCoverAndRemovesImages(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Zucchini")
	ids := f.importImages(t, 3)

	e, err := f.svc.Create(f.ctx, Input{Name: "Zucchini", PlantTypeID: tomato.ID, ImageIDs: ids})
	if err != nil {
		t.Fatal(err)
	}

	// Keep only images 2 and 3 and make image 3 the cover.
	e, err = f.svc.Update(f.ctx, e.ID, Input{Name: "Zucchini", PlantTypeID: tomato.ID, ImageIDs: ids[1:], CoverImageID: &ids[2]})
	if err != nil {
		t.Fatal(err)
	}

	if len(e.Images) != 2 {
		t.Fatalf("got %d images, want 2", len(e.Images))
	}
	if e.Images[0].ID != ids[2] || !e.Images[0].IsCover {
		t.Errorf("image 3 should be the cover: %+v", e.Images)
	}
	if files, _ := f.storage.List(); len(files) != 2 {
		t.Errorf("got %d files, want 2 (removed image file must be deleted)", len(files))
	}
}

func TestDeleteRemovesImageFilesAndValues(t *testing.T) {
	f := newFixture(t)
	apple := f.newType(t, "Apfel")
	note := f.newAttr(t, apple.ID, "Notiz", schema.FieldText)
	ids := f.importImages(t, 2)

	e, err := f.svc.Create(f.ctx, Input{Name: "Boskoop", PlantTypeID: apple.ID, ImageIDs: ids,
		Values: []ValueInput{{AttributeID: note.ID, Value: "sauer"}}})
	if err != nil {
		t.Fatal(err)
	}
	if err := f.svc.Delete(f.ctx, e.ID); err != nil {
		t.Fatal(err)
	}

	if files, _ := f.storage.List(); len(files) != 0 {
		t.Errorf("got %d files, want 0", len(files))
	}
	if list, _ := f.svc.List(f.ctx); len(list) != 0 {
		t.Errorf("got %d entries, want 0", len(list))
	}
	var n int
	f.db.QueryRow("SELECT COUNT(*) FROM entry_attribute_values").Scan(&n)
	if n != 0 {
		t.Errorf("got %d values, want 0", n)
	}
}

func TestCannotTakeImagesOfOtherEntry(t *testing.T) {
	f := newFixture(t)
	pt := f.newType(t, "Tomate")
	ids := f.importImages(t, 1)

	if _, err := f.svc.Create(f.ctx, Input{Name: "Erste", PlantTypeID: pt.ID, ImageIDs: ids}); err != nil {
		t.Fatal(err)
	}
	// The second entry must not be able to steal the image; the whole save is rolled back.
	if _, err := f.svc.Create(f.ctx, Input{Name: "Zweite", PlantTypeID: pt.ID, ImageIDs: ids}); err == nil {
		t.Fatal("expected an error when linking another entry's image")
	}
	if list, _ := f.svc.List(f.ctx); len(list) != 1 {
		t.Errorf("got %d entries, want 1 (failed create must be rolled back)", len(list))
	}
}

func TestListShowsTypeAttributesCoverAndCount(t *testing.T) {
	f := newFixture(t)
	pear := f.newType(t, "Birne")
	color := f.newAttr(t, pear.ID, "Farbe", schema.FieldSelect)
	f.newAttr(t, pear.ID, "Notiz", schema.FieldText)
	green := f.newOption(t, color.ID, "Grün")
	ids := f.importImages(t, 2)

	_, err := f.svc.Create(f.ctx, Input{Name: "Williams", PlantTypeID: pear.ID, ImageIDs: ids, CoverImageID: &ids[1],
		Values: []ValueInput{{AttributeID: color.ID, OptionID: &green.ID}}})
	if err != nil {
		t.Fatal(err)
	}
	list, err := f.svc.List(f.ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].ImageCount != 2 || list[0].CoverURL == "" || list[0].PlantType.Name != "Birne" {
		t.Fatalf("unexpected summary: %+v", list)
	}
	// The summary contains only filled attributes.
	if a := list[0].Attributes; len(a) != 1 || a[0].Value != "Grün" || a[0].OptionID == nil {
		t.Errorf("summary attributes: %+v", a)
	}
}

func TestAvailabilityIsStoredAndListed(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")

	// A new entry is only available when the input says so.
	yes, err := f.svc.Create(f.ctx, Input{Name: "Ochsenherz", PlantTypeID: tomato.ID, Available: true})
	if err != nil {
		t.Fatal(err)
	}
	no, err := f.svc.Create(f.ctx, Input{Name: "Roma", PlantTypeID: tomato.ID})
	if err != nil {
		t.Fatal(err)
	}
	if !yes.Available || no.Available {
		t.Fatalf("got available %v and %v, want true and false", yes.Available, no.Available)
	}

	// The list carries the flag for the card icon.
	list, err := f.svc.List(f.ctx)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, s := range list {
		got[s.Name] = s.Available
	}
	if !got["Ochsenherz"] || got["Roma"] {
		t.Errorf("list availability: %v", got)
	}

	// An update can switch it.
	no, err = f.svc.Update(f.ctx, no.ID, Input{Name: "Roma", PlantTypeID: tomato.ID, Available: true})
	if err != nil || !no.Available {
		t.Fatalf("after update: available %v (%v), want true", no.Available, err)
	}
}

func TestNumberIsStoredTrimmedAndListed(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")

	// Leading/trailing whitespace is trimmed; duplicates and empty values are allowed.
	first, err := f.svc.Create(f.ctx, Input{Name: "Ochsenherz", Number: " T-01 ", PlantTypeID: tomato.ID})
	if err != nil {
		t.Fatal(err)
	}
	second, err := f.svc.Create(f.ctx, Input{Name: "Roma", Number: "T-01", PlantTypeID: tomato.ID})
	if err != nil {
		t.Fatal(err)
	}
	empty, err := f.svc.Create(f.ctx, Input{Name: "Cherry", PlantTypeID: tomato.ID})
	if err != nil {
		t.Fatal(err)
	}
	if first.Number != "T-01" || second.Number != "T-01" || empty.Number != "" {
		t.Fatalf("got numbers %q, %q, %q", first.Number, second.Number, empty.Number)
	}

	// The list carries the number so the frontend can search by it.
	list, err := f.svc.List(f.ctx)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, s := range list {
		got[s.Name] = s.Number
	}
	if got["Ochsenherz"] != "T-01" || got["Roma"] != "T-01" || got["Cherry"] != "" {
		t.Errorf("list numbers: %v", got)
	}

	// An update can change or clear the number.
	updated, err := f.svc.Update(f.ctx, first.ID, Input{Name: "Ochsenherz", Number: "  T-02  ", PlantTypeID: tomato.ID})
	if err != nil || updated.Number != "T-02" {
		t.Fatalf("after update: number %q (%v), want T-02", updated.Number, err)
	}
	cleared, err := f.svc.Update(f.ctx, first.ID, Input{Name: "Ochsenherz", Number: "   ", PlantTypeID: tomato.ID})
	if err != nil || cleared.Number != "" {
		t.Fatalf("after clear: number %q (%v), want empty", cleared.Number, err)
	}

	// Numbers longer than the limit are rejected.
	tooLong := strings.Repeat("a", maxNumberLength+1)
	if _, err := f.svc.Create(f.ctx, Input{Name: "Lang", Number: tooLong, PlantTypeID: tomato.ID}); err == nil {
		t.Error("expected an error for a number exceeding max length")
	}
}

func TestMonthsAreStoredSorted(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	sowing := f.newAttr(t, tomato.ID, "Aussaat", schema.FieldMonths)
	save := func(value string) (Entry, error) {
		return f.svc.Create(f.ctx, Input{Name: "x", PlantTypeID: tomato.ID,
			Values: []ValueInput{{AttributeID: sowing.ID, Value: value}}})
	}

	for in, want := range map[string]string{
		"2,3,4":        "2,3,4",
		"12, 11 ,1,11": "1,11,12", // across the turn of the year, with a duplicate
		"":             "",
	} {
		e, err := save(in)
		if err != nil {
			t.Fatalf("%q: %v", in, err)
		}
		if got := e.Attributes[0].Value; got != want {
			t.Errorf("%q: got %q, want %q", in, got, want)
		}
	}

	for _, in := range []string{"0", "13", "2,,3", "Februar", "2026-02-26"} {
		if _, err := save(in); err == nil {
			t.Errorf("%q: expected a validation error", in)
		}
	}
}
