package schema

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"gemuese-db/internal/database"
)

// newTestService returns a service backed by a fresh in-memory database.
func newTestService(t *testing.T) (*Service, *sql.DB) {
	t.Helper()
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return NewService(db, NewRepository(db)), db
}

// addEntry inserts an entry of the given type directly via SQL and returns its id.
func addEntry(t *testing.T, db *sql.DB, typeID int64) int64 {
	t.Helper()
	res, err := db.Exec(`INSERT INTO entries (name, plant_type_id, created_at, updated_at) VALUES ('x', ?, '', '')`, typeID)
	if err != nil {
		t.Fatal(err)
	}
	id, _ := res.LastInsertId()
	return id
}

// setValue stores a value for an entry directly via SQL.
func setValue(t *testing.T, db *sql.DB, entryID, attrID int64, value string, optionID *int64) {
	t.Helper()
	if _, err := db.Exec(`INSERT INTO entry_attribute_values (entry_id, attribute_id, value, option_id) VALUES (?, ?, ?, ?)`,
		entryID, attrID, value, optionID); err != nil {
		t.Fatal(err)
	}
}

// findType returns the type with the given id from ListTypes.
func findType(t *testing.T, svc *Service, id int64) PlantType {
	t.Helper()
	types, err := svc.ListTypes(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, pt := range types {
		if pt.ID == id {
			return pt
		}
	}
	t.Fatalf("type %d not found", id)
	return PlantType{}
}

func TestCreateTypeAndList(t *testing.T) {
	ctx := context.Background()
	svc, _ := newTestService(t)

	for _, name := range []string{"Tomate", "kartoffel", "  Apfel  "} {
		if _, err := svc.CreateType(ctx, name); err != nil {
			t.Fatal(err)
		}
	}
	types, err := svc.ListTypes(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"Apfel", "kartoffel", "Tomate"} // case-insensitive order, trimmed
	for i, pt := range types {
		if pt.Name != want[i] {
			t.Errorf("type %d: got %q, want %q", i, pt.Name, want[i])
		}
	}

	if _, err := svc.CreateType(ctx, "TOMATE"); err == nil {
		t.Error("duplicate type name (ignoring case) should be rejected")
	}
	if _, err := svc.CreateType(ctx, "   "); err == nil {
		t.Error("empty name should be rejected")
	}
}

func TestCreateAttributeAppendsAndValidates(t *testing.T) {
	ctx := context.Background()
	svc, _ := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	potato, _ := svc.CreateType(ctx, "Kartoffel")

	a1, err := svc.CreateAttribute(ctx, tomato.ID, "Farbe", FieldSelect)
	if err != nil {
		t.Fatal(err)
	}
	a2, err := svc.CreateAttribute(ctx, tomato.ID, "Wuchshöhe", FieldNumber)
	if err != nil {
		t.Fatal(err)
	}
	if a1.SortOrder != 1 || a2.SortOrder != 2 {
		t.Errorf("sort order: got %d and %d, want 1 and 2", a1.SortOrder, a2.SortOrder)
	}

	if _, err := svc.CreateAttribute(ctx, tomato.ID, "farbe", FieldText); err == nil {
		t.Error("duplicate column in the same type should be rejected")
	}
	if _, err := svc.CreateAttribute(ctx, potato.ID, "Farbe", FieldSelect); err != nil {
		t.Errorf("another type may have its own column with the same name: %v", err)
	}
	if _, err := svc.CreateAttribute(ctx, tomato.ID, "Gewicht", FieldType("float")); err == nil {
		t.Error("unknown field type should be rejected")
	}
	if _, err := svc.CreateAttribute(ctx, 999, "Gewicht", FieldText); err == nil {
		t.Error("attribute for a missing type should be rejected")
	}
}

func TestNewAttributeIsEmptyForExistingEntries(t *testing.T) {
	ctx := context.Background()
	svc, db := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	color, _ := svc.CreateAttribute(ctx, tomato.ID, "Farbe", FieldSelect)
	red, _ := svc.CreateOption(ctx, color.ID, "Rot")

	e1 := addEntry(t, db, tomato.ID)
	addEntry(t, db, tomato.ID)
	setValue(t, db, e1, color.ID, "", &red.ID)

	if _, err := svc.CreateAttribute(ctx, tomato.ID, "Wuchshöhe", FieldNumber); err != nil {
		t.Fatal(err)
	}

	pt := findType(t, svc, tomato.ID)
	if pt.EntryCount != 2 {
		t.Errorf("entry count: got %d, want 2", pt.EntryCount)
	}
	if len(pt.Attributes) != 2 {
		t.Fatalf("got %d attributes, want 2", len(pt.Attributes))
	}
	if pt.Attributes[0].FilledCount != 1 || pt.Attributes[1].FilledCount != 0 {
		t.Errorf("filled counts: got %d and %d, want 1 and 0", pt.Attributes[0].FilledCount, pt.Attributes[1].FilledCount)
	}
	if opts := pt.Attributes[0].Options; len(opts) != 1 || opts[0].UsageCount != 1 {
		t.Errorf("options: %+v", opts)
	}
}

func TestReorderAttributes(t *testing.T) {
	ctx := context.Background()
	svc, _ := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	a, _ := svc.CreateAttribute(ctx, tomato.ID, "A", FieldText)
	b, _ := svc.CreateAttribute(ctx, tomato.ID, "B", FieldText)
	c, _ := svc.CreateAttribute(ctx, tomato.ID, "C", FieldText)

	if err := svc.ReorderAttributes(ctx, tomato.ID, []int64{c.ID, a.ID, b.ID}); err != nil {
		t.Fatal(err)
	}
	pt := findType(t, svc, tomato.ID)
	got := []string{pt.Attributes[0].Name, pt.Attributes[1].Name, pt.Attributes[2].Name}
	if got[0] != "C" || got[1] != "A" || got[2] != "B" {
		t.Errorf("order: got %v, want [C A B]", got)
	}

	// Missing, duplicate or foreign ids are rejected and change nothing.
	for _, ids := range [][]int64{{a.ID, b.ID}, {a.ID, a.ID, b.ID}, {a.ID, b.ID, 999}} {
		if err := svc.ReorderAttributes(ctx, tomato.ID, ids); err == nil {
			t.Errorf("reorder with %v should fail", ids)
		}
	}
	if pt := findType(t, svc, tomato.ID); pt.Attributes[0].Name != "C" {
		t.Error("failed reorder must not change the order")
	}
}

func TestDeleteTypeRules(t *testing.T) {
	ctx := context.Background()
	svc, db := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	empty, _ := svc.CreateType(ctx, "Leer")
	if _, err := svc.CreateAttribute(ctx, empty.ID, "Farbe", FieldSelect); err != nil {
		t.Fatal(err)
	}
	addEntry(t, db, tomato.ID)

	if err := svc.DeleteType(ctx, tomato.ID); err == nil {
		t.Error("deleting a type with entries should fail")
	}
	if err := svc.DeleteType(ctx, empty.ID); err != nil {
		t.Fatalf("deleting an unused type: %v", err)
	}
	var n int
	db.QueryRow("SELECT COUNT(*) FROM attribute_definitions").Scan(&n)
	if n != 0 {
		t.Errorf("attributes of the deleted type remain: %d", n)
	}
}

func TestDeleteAttributeRemovesValues(t *testing.T) {
	ctx := context.Background()
	svc, db := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	color, _ := svc.CreateAttribute(ctx, tomato.ID, "Farbe", FieldSelect)
	red, _ := svc.CreateOption(ctx, color.ID, "Rot")
	e := addEntry(t, db, tomato.ID)
	setValue(t, db, e, color.ID, "", &red.ID)

	if err := svc.DeleteAttribute(ctx, color.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	db.QueryRow("SELECT COUNT(*) FROM entry_attribute_values").Scan(&n)
	if n != 0 {
		t.Errorf("values of the deleted attribute remain: %d", n)
	}
}

func TestOptionRules(t *testing.T) {
	ctx := context.Background()
	svc, db := newTestService(t)
	tomato, _ := svc.CreateType(ctx, "Tomate")
	color, _ := svc.CreateAttribute(ctx, tomato.ID, "Farbe", FieldSelect)
	height, _ := svc.CreateAttribute(ctx, tomato.ID, "Höhe", FieldNumber)

	if _, err := svc.CreateOption(ctx, height.ID, "hoch"); err == nil {
		t.Error("options for a non-select column should be rejected")
	}

	red, err := svc.CreateOption(ctx, color.ID, "Rot")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.CreateOption(ctx, color.ID, "rot"); err == nil {
		t.Error("duplicate option (ignoring case) should be rejected")
	}

	e := addEntry(t, db, tomato.ID)
	setValue(t, db, e, color.ID, "", &red.ID)
	if err := svc.DeleteOption(ctx, red.ID); err == nil {
		t.Error("deleting a used option should fail")
	}

	if err := svc.RenameOption(ctx, red.ID, "Dunkelrot"); err != nil {
		t.Fatal(err)
	}
	var name string
	db.QueryRow(`SELECT o.name FROM entry_attribute_values v JOIN attribute_options o ON o.id = v.option_id`).Scan(&name)
	if name != "Dunkelrot" {
		t.Errorf("entry should show the renamed option, got %q", name)
	}

	unused, _ := svc.CreateOption(ctx, color.ID, "Gelb")
	if err := svc.DeleteOption(ctx, unused.ID); err != nil {
		t.Errorf("deleting an unused option: %v", err)
	}
}

func TestRenameMissing(t *testing.T) {
	svc, _ := newTestService(t)
	ctx := context.Background()
	if err := svc.RenameType(ctx, 999, "x"); err == nil {
		t.Error("renaming a missing type should fail")
	}
	if err := svc.RenameAttribute(ctx, 999, "x"); err == nil {
		t.Error("renaming a missing attribute should fail")
	}
	_, err := NewRepository(svc.db).TypeName(ctx, 999)
	if !errors.Is(err, ErrNotFound) {
		t.Errorf("got %v, want ErrNotFound", err)
	}
}
