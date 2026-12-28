package database

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestMigrateCreatesTables(t *testing.T) {
	db, err := OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	for _, table := range []string{"plant_types", "attribute_definitions", "attribute_options", "entry_attribute_values", "entries", "images", "sheet_formats", "label_templates", "label_template_types", "label_template_fields", "label_field_attributes"} {
		var name string
		err := db.QueryRow("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", table).Scan(&name)
		if err != nil {
			t.Errorf("table %s missing: %v", table, err)
		}
	}
}

func TestMigrateIsIdempotent(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")

	// Opening twice must not re-run migrations (CREATE TABLE would fail).
	for i := 0; i < 2; i++ {
		db, err := Open(path)
		if err != nil {
			t.Fatalf("open #%d: %v", i+1, err)
		}
		db.Close()
	}

	// A new database has nothing to lose, so no backup is written.
	if _, err := os.Stat(filepath.Join(filepath.Dir(path), BackupDirName)); !os.IsNotExist(err) {
		t.Errorf("expected no backup folder for a new database, got %v", err)
	}
}

func TestMigrateRejectsNewerSchema(t *testing.T) {
	db, err := OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if _, err := db.Exec("PRAGMA user_version = 999"); err != nil {
		t.Fatal(err)
	}
	if err := Migrate(context.Background(), db); !errors.Is(err, ErrNewerSchema) {
		t.Fatalf("expected ErrNewerSchema, got %v", err)
	}
}

// openRaw opens a database file without running migrations.
func openRaw(t *testing.T, path string) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+filepath.ToSlash(path)+"?"+pragmas())
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { db.Close() })
	return db
}

// mustExec runs SQL statements and fails the test on error.
func mustExec(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.Exec(query, args...); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

// seedVersion3 fills a database in the state of migration 003 with
// entries with and without variety, color and genus, plus images.
func seedVersion3(t *testing.T, db *sql.DB) {
	t.Helper()
	mustExec(t, db, `
INSERT INTO varieties (id, name) VALUES (1, 'Tomate'), (2, 'Kartoffel'), (3, 'Blumen');
INSERT INTO genera (id, name) VALUES (1, 'Solanum');
INSERT INTO colors (id, name) VALUES (1, 'Rot'), (2, 'Gelb'), (3, 'Unbenutzt');
INSERT INTO entries (id, name, description, variety_id, genus_id, color_id, created_at, updated_at) VALUES
  (1, 'Ochsenherz', 'groß', 1, 1, 1, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z'),
  (2, 'Goldene Königin', '', 1, NULL, 2, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  (3, 'Afra', '', 2, NULL, 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  (4, 'Ohne Sorte', '', NULL, 1, 2, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  (5, 'Ganz leer', '', NULL, NULL, NULL, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
INSERT INTO images (id, entry_id, path, is_cover, updated_at) VALUES
  (1, 1, 'a.jpg', 1, ''),
  (2, 1, 'b.jpg', 0, ''),
  (3, 3, 'c.jpg', 1, ''),
  (4, NULL, 'd.jpg', 0, '');`)
}

// attributeValues returns the select values of every entry as
// entry id -> attribute name -> option name.
func attributeValues(t *testing.T, db *sql.DB) map[int64]map[string]string {
	t.Helper()
	rows, err := db.Query(`
SELECT v.entry_id, a.name, o.name
FROM entry_attribute_values v
JOIN attribute_definitions a ON a.id = v.attribute_id
JOIN attribute_options o ON o.id = v.option_id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()

	got := map[int64]map[string]string{}
	for rows.Next() {
		var id int64
		var attr, opt string
		if err := rows.Scan(&id, &attr, &opt); err != nil {
			t.Fatal(err)
		}
		if got[id] == nil {
			got[id] = map[string]string{}
		}
		got[id][attr] = opt
	}
	return got
}

// queryStrings returns the first column of all rows as strings.
func queryStrings(t *testing.T, db *sql.DB, query string, args ...any) []string {
	t.Helper()
	rows, err := db.Query(query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		out = append(out, s)
	}
	return out
}

func TestMigrate004KeepsAllData(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "gemuese.db")
	backupDir := filepath.Join(dir, BackupDirName)

	db := openRaw(t, path)
	if err := migrateTo(ctx, db, "", 3); err != nil {
		t.Fatal(err)
	}
	seedVersion3(t, db)

	// Stop at 004, later migrations have their own tests.
	if err := migrateTo(ctx, db, backupDir, 4); err != nil {
		t.Fatalf("migrate to 004: %v", err)
	}

	var version int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != 4 {
		t.Fatalf("user_version: got %d (%v), want 4", version, err)
	}

	// Entries keep id, name, description and timestamps.
	got := queryStrings(t, db, `SELECT id || '|' || name || '|' || description || '|' || created_at || '|' || updated_at FROM entries ORDER BY id`)
	want := []string{
		"1|Ochsenherz|groß|2026-01-01T00:00:00Z|2026-01-02T00:00:00Z",
		"2|Goldene Königin||2026-01-01T00:00:00Z|2026-01-01T00:00:00Z",
		"3|Afra||2026-01-01T00:00:00Z|2026-01-01T00:00:00Z",
		"4|Ohne Sorte||2026-01-01T00:00:00Z|2026-01-01T00:00:00Z",
		"5|Ganz leer||2026-01-01T00:00:00Z|2026-01-01T00:00:00Z",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entries:\n got %v\nwant %v", got, want)
	}

	// Images are untouched, including the unassigned one.
	got = queryStrings(t, db, `SELECT id || '|' || COALESCE(entry_id, '-') || '|' || path || '|' || is_cover FROM images ORDER BY id`)
	want = []string{"1|1|a.jpg|1", "2|1|b.jpg|0", "3|3|c.jpg|1", "4|-|d.jpg|0"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("images:\n got %v\nwant %v", got, want)
	}

	// Varieties become plant types with the same ids; "Allgemein" catches entries without one.
	got = queryStrings(t, db, `SELECT id || '|' || name FROM plant_types ORDER BY id`)
	want = []string{"1|Tomate", "2|Kartoffel", "3|Blumen", "4|Allgemein"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("plant types:\n got %v\nwant %v", got, want)
	}

	got = queryStrings(t, db, `SELECT e.id || '|' || p.name FROM entries e JOIN plant_types p ON p.id = e.plant_type_id ORDER BY e.id`)
	want = []string{"1|Tomate", "2|Tomate", "3|Kartoffel", "4|Allgemein", "5|Allgemein"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("entry types:\n got %v\nwant %v", got, want)
	}

	// Each type only gets the attributes its entries actually used.
	got = queryStrings(t, db, `
SELECT p.name || '|' || a.name || '|' || a.field_type || '|' || a.sort_order
FROM attribute_definitions a JOIN plant_types p ON p.id = a.plant_type_id
ORDER BY p.id, a.sort_order`)
	want = []string{
		"Tomate|Farbe|select|1", "Tomate|Gattung|select|2",
		"Kartoffel|Farbe|select|1",
		"Allgemein|Farbe|select|1", "Allgemein|Gattung|select|2",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("attributes:\n got %v\nwant %v", got, want)
	}

	// Options contain only the values used by entries of that type.
	got = queryStrings(t, db, `
SELECT o.name FROM attribute_options o
JOIN attribute_definitions a ON a.id = o.attribute_id
WHERE a.plant_type_id = 1 AND a.name = 'Farbe' ORDER BY o.name`)
	if want = []string{"Gelb", "Rot"}; !reflect.DeepEqual(got, want) {
		t.Errorf("Tomate colors: got %v, want %v", got, want)
	}

	values := attributeValues(t, db)
	wantValues := map[int64]map[string]string{
		1: {"Farbe": "Rot", "Gattung": "Solanum"},
		2: {"Farbe": "Gelb"},
		3: {"Farbe": "Rot"},
		4: {"Farbe": "Gelb", "Gattung": "Solanum"},
	}
	if !reflect.DeepEqual(values, wantValues) {
		t.Errorf("values:\n got %v\nwant %v", values, wantValues)
	}

	// The old tables and columns are gone.
	for _, table := range []string{"varieties", "genera", "colors"} {
		var n int
		db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?", table).Scan(&n)
		if n != 0 {
			t.Errorf("table %s should be dropped", table)
		}
	}
	cols := strings.Join(queryStrings(t, db, "SELECT name FROM pragma_table_info('entries') ORDER BY cid"), ",")
	if cols != "id,name,description,created_at,updated_at,plant_type_id" {
		t.Errorf("entries columns: %s", cols)
	}

	// The database is consistent.
	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
	if res := queryStrings(t, db, "PRAGMA integrity_check"); len(res) != 1 || res[0] != "ok" {
		t.Errorf("integrity check: %v", res)
	}

	// A backup with the state before the migration was written.
	files, err := os.ReadDir(backupDir)
	if err != nil || len(files) != 1 || !strings.HasPrefix(files[0].Name(), "gemuese.db.bak-v3-") {
		t.Fatalf("expected one backup of version 3, got %v (%v)", files, err)
	}
	backup := openRaw(t, filepath.Join(backupDir, files[0].Name()))
	var backupVersion, backupEntries int
	backup.QueryRow("PRAGMA user_version").Scan(&backupVersion)
	backup.QueryRow("SELECT COUNT(*) FROM entries WHERE variety_id IS NOT NULL").Scan(&backupEntries)
	if backupVersion != 3 || backupEntries != 3 {
		t.Errorf("backup: version %d with %d entries with variety, want 3 and 3", backupVersion, backupEntries)
	}
}

func TestMigrate004Constraints(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 3); err != nil {
		t.Fatal(err)
	}
	seedVersion3(t, db)
	if err := Migrate(ctx, db); err != nil {
		t.Fatal(err)
	}

	// The triggers make plant_type_id required.
	if _, err := db.Exec(`INSERT INTO entries (name, created_at, updated_at) VALUES ('x', '', '')`); err == nil {
		t.Error("insert without plant_type_id should fail")
	}
	if _, err := db.Exec(`UPDATE entries SET plant_type_id = NULL WHERE id = 1`); err == nil {
		t.Error("clearing plant_type_id should fail")
	}

	// A type that is still used by entries cannot be deleted.
	if _, err := db.Exec(`DELETE FROM plant_types WHERE id = 1`); err == nil {
		t.Error("deleting a used plant type should fail")
	}

	// An option that is still used cannot be deleted on its own ...
	if _, err := db.Exec(`DELETE FROM attribute_options WHERE name = 'Rot' AND attribute_id = (SELECT id FROM attribute_definitions WHERE plant_type_id = 1 AND name = 'Farbe')`); err == nil {
		t.Error("deleting a used option should fail")
	}

	// ... but deleting the whole attribute removes its options and values together.
	mustExec(t, db, `DELETE FROM attribute_definitions WHERE plant_type_id = 1 AND name = 'Farbe'`)
	var n int
	db.QueryRow(`SELECT COUNT(*) FROM entry_attribute_values WHERE entry_id IN (1, 2)`).Scan(&n)
	if n != 1 { // only "Gattung" of entry 1 remains
		t.Errorf("got %d values for the Tomate entries, want 1", n)
	}

	// Deleting an entry removes its values and images.
	mustExec(t, db, `DELETE FROM entries WHERE id = 1`)
	db.QueryRow(`SELECT COUNT(*) FROM entry_attribute_values WHERE entry_id = 1`).Scan(&n)
	if n != 0 {
		t.Errorf("values of a deleted entry remain: %d", n)
	}
}

func TestBackupPrunesOldFiles(t *testing.T) {
	dir := t.TempDir()
	for i := 0; i < keepBackups+3; i++ {
		name := filepath.Join(dir, backupPrefix+"v1-"+strings.Repeat("x", i+1))
		if err := os.WriteFile(name, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// Unrelated files are never touched.
	if err := os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}

	if err := pruneBackups(dir); err != nil {
		t.Fatal(err)
	}
	files, _ := os.ReadDir(dir)
	if len(files) != keepBackups+1 {
		t.Errorf("got %d files, want %d backups plus notes.txt", len(files), keepBackups)
	}
}

// Migration 005 adds the availability flag; existing entries start as available.
func TestMigrate005AddsAvailable(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 4); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, "INSERT INTO plant_types (id, name) VALUES (1, 'Tomate')")
	mustExec(t, db, `INSERT INTO entries (id, name, description, plant_type_id, created_at, updated_at)
VALUES (1, 'Ochsenherz', '', 1, 't', 't')`)

	if err := Migrate(ctx, db); err != nil {
		t.Fatalf("migrate to 005: %v", err)
	}

	var available int
	if err := db.QueryRow("SELECT available FROM entries WHERE id = 1").Scan(&available); err != nil || available != 1 {
		t.Fatalf("existing entry: got available %d (%v), want 1", available, err)
	}
	// Only 0 and 1 are allowed.
	if _, err := db.Exec("UPDATE entries SET available = 2 WHERE id = 1"); err == nil {
		t.Error("available = 2 was accepted")
	}
}

// Migration 006 adds the optional user-chosen number; existing entries start with an empty value.
func TestMigrate006AddsNumber(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 5); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, "INSERT INTO plant_types (id, name) VALUES (1, 'Tomate')")
	mustExec(t, db, `INSERT INTO entries (id, name, description, plant_type_id, available, created_at, updated_at)
VALUES (1, 'Ochsenherz', '', 1, 1, 't', 't')`)

	if err := Migrate(ctx, db); err != nil {
		t.Fatalf("migrate to 006: %v", err)
	}

	var number string
	if err := db.QueryRow("SELECT number FROM entries WHERE id = 1").Scan(&number); err != nil || number != "" {
		t.Fatalf("existing entry: got number %q (%v), want empty", number, err)
	}
	mustExec(t, db, "UPDATE entries SET number = 'T-01' WHERE id = 1")
	if err := db.QueryRow("SELECT number FROM entries WHERE id = 1").Scan(&number); err != nil || number != "T-01" {
		t.Fatalf("updated entry: got number %q (%v), want T-01", number, err)
	}
}

// seedVersion6 fills a database in the state of migration 006 with two types,
// their columns, an entry with a value and an image.
func seedVersion6(t *testing.T, db *sql.DB) {
	t.Helper()
	mustExec(t, db, `
INSERT INTO plant_types (id, name) VALUES (1, 'Tomate'), (2, 'Kartoffel');
INSERT INTO attribute_definitions (id, plant_type_id, name, field_type, sort_order) VALUES
  (10, 1, 'Farbe', 'select', 1), (20, 2, 'Farbe', 'text', 1);
INSERT INTO attribute_options (id, attribute_id, name) VALUES (100, 10, 'Rot');
INSERT INTO entries (id, name, number, description, plant_type_id, available, created_at, updated_at)
VALUES (1, 'Ochsenherz', 'T-01', 'groß', 1, 0, 't1', 't2');
INSERT INTO entry_attribute_values (id, entry_id, attribute_id, value, option_id) VALUES (1, 1, 10, '', 100);
INSERT INTO images (id, entry_id, path, is_cover, updated_at) VALUES (1, 1, 'a.jpg', 1, 't');`)
}

// Migration 007 adds the label tables and must not touch existing data.
func TestMigrate007KeepsAllData(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)

	snapshots := []string{
		`SELECT id || '|' || name FROM plant_types ORDER BY id`,
		`SELECT id || '|' || plant_type_id || '|' || name || '|' || field_type || '|' || sort_order FROM attribute_definitions ORDER BY id`,
		`SELECT id || '|' || attribute_id || '|' || name FROM attribute_options ORDER BY id`,
		`SELECT id || '|' || name || '|' || number || '|' || description || '|' || plant_type_id || '|' || available || '|' || created_at || '|' || updated_at FROM entries ORDER BY id`,
		`SELECT id || '|' || entry_id || '|' || attribute_id || '|' || value || '|' || option_id FROM entry_attribute_values ORDER BY id`,
		`SELECT id || '|' || entry_id || '|' || path || '|' || is_cover FROM images ORDER BY id`,
	}
	before := make([][]string, len(snapshots))
	for i, q := range snapshots {
		if before[i] = queryStrings(t, db, q); len(before[i]) == 0 {
			t.Fatalf("no seed data for %s", q)
		}
	}

	if err := migrateTo(ctx, db, "", 7); err != nil {
		t.Fatalf("migrate to 007: %v", err)
	}

	for i, q := range snapshots {
		if after := queryStrings(t, db, q); !reflect.DeepEqual(after, before[i]) {
			t.Errorf("%s:\n got %v\nwant %v", q, after, before[i])
		}
	}

	// The starting formats exist and no type has a default template yet.
	got := queryStrings(t, db, `SELECT name || '|' || columns || 'x' || rows || '|' || cut_marks FROM sheet_formats ORDER BY id`)
	want := []string{
		"3 x 8 (70 x 37 mm)|3x8|0",
		"3 x 7 (63,5 x 38,1 mm)|3x7|0",
		"Zum Ausschneiden 2 x 5 (90 x 50 mm)|2x5|1",
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("sheet formats:\n got %v\nwant %v", got, want)
	}
	if n := queryStrings(t, db, `SELECT id FROM plant_types WHERE default_label_template_id IS NOT NULL`); len(n) != 0 {
		t.Errorf("types with a default template: %v", n)
	}

	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
	if res := queryStrings(t, db, "PRAGMA integrity_check"); len(res) != 1 || res[0] != "ok" {
		t.Errorf("integrity check: %v", res)
	}
}

func TestMigrate007Constraints(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)
	if err := migrateTo(ctx, db, "", 7); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, `
INSERT INTO label_templates (id, name, sheet_format_id, applies_to_all, created_at, updated_at) VALUES (1, 'Klein', 1, 0, 't', 't');
INSERT INTO label_template_types (template_id, plant_type_id) VALUES (1, 1), (1, 2);
INSERT INTO label_template_fields (id, template_id, sort_order, kind) VALUES (1, 1, 1, 'name'), (2, 1, 2, 'attribute');
INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (2, 10), (2, 20);
UPDATE plant_types SET default_label_template_id = 1;`)

	// CHECK, UNIQUE and RESTRICT reject invalid changes.
	for _, q := range []string{
		`UPDATE sheet_formats SET label_width_mm = 0 WHERE id = 1`,
		`UPDATE sheet_formats SET rows = 0 WHERE id = 1`,
		`UPDATE sheet_formats SET margin_top_mm = -1 WHERE id = 1`,
		`UPDATE sheet_formats SET cut_marks = 2 WHERE id = 1`,
		`UPDATE sheet_formats SET name = '3 X 8 (70 X 37 MM)' WHERE id = 2`,
		`UPDATE label_templates SET padding_mm = -1`,
		`UPDATE label_templates SET applies_to_all = 2`,
		`UPDATE label_template_fields SET kind = 'image' WHERE id = 1`,
		`UPDATE label_template_fields SET font_size_pt = 3 WHERE id = 1`,
		`UPDATE label_template_fields SET align = 'justify' WHERE id = 1`,
		`UPDATE label_template_fields SET max_lines = 21 WHERE id = 1`,
		`UPDATE plant_types SET default_label_template_id = 99 WHERE id = 1`,
		`DELETE FROM sheet_formats WHERE id = 1`, // used by the template
	} {
		if _, err := db.Exec(q); err == nil {
			t.Errorf("should fail: %s", q)
		}
	}

	// Deleting a column removes only its link; the field and the other link stay.
	mustExec(t, db, `DELETE FROM attribute_definitions WHERE id = 10`)
	if got := queryStrings(t, db, `SELECT attribute_id FROM label_field_attributes`); !reflect.DeepEqual(got, []string{"20"}) {
		t.Errorf("links after deleting a column: %v", got)
	}

	// Deleting a type removes its assignment, but not the template.
	mustExec(t, db, `DELETE FROM plant_types WHERE id = 2`)
	if got := queryStrings(t, db, `SELECT plant_type_id FROM label_template_types`); !reflect.DeepEqual(got, []string{"1"}) {
		t.Errorf("assigned types after deleting a type: %v", got)
	}
	if got := queryStrings(t, db, `SELECT applies_to_all FROM label_templates`); !reflect.DeepEqual(got, []string{"0"}) {
		t.Errorf("template after deleting a type: %v", got)
	}

	// Deleting the template removes its rows and clears the default of the type.
	mustExec(t, db, `DELETE FROM label_templates WHERE id = 1`)
	for _, table := range []string{"label_template_types", "label_template_fields", "label_field_attributes"} {
		if got := queryStrings(t, db, "SELECT rowid FROM "+table); len(got) != 0 {
			t.Errorf("%s still has %d rows", table, len(got))
		}
	}
	if got := queryStrings(t, db, `SELECT id FROM plant_types WHERE default_label_template_id IS NULL`); !reflect.DeepEqual(got, []string{"1"}) {
		t.Errorf("types without default: %v", got)
	}
	mustExec(t, db, `DELETE FROM sheet_formats WHERE id = 1`) // no longer used
}

// Migration 008 adds the cover image; existing templates stay without one.
func TestMigrate008AddsLabelImage(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)
	if err := migrateTo(ctx, db, "", 7); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, `
INSERT INTO label_templates (id, name, sheet_format_id, applies_to_all, padding_mm, created_at, updated_at) VALUES (1, 'Klein', 1, 0, 3, 't1', 't2');
INSERT INTO label_template_types (template_id, plant_type_id) VALUES (1, 1);
INSERT INTO label_template_fields (id, template_id, sort_order, kind) VALUES (1, 1, 1, 'name'), (2, 1, 2, 'attribute');
INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (2, 10);
UPDATE plant_types SET default_label_template_id = 1 WHERE id = 1;`)

	if err := migrateTo(ctx, db, "", 8); err != nil {
		t.Fatalf("migrate to 008: %v", err)
	}

	got := queryStrings(t, db, `
SELECT name || '|' || sheet_format_id || '|' || applies_to_all || '|' || padding_mm || '|' || created_at || '|' || updated_at
       || '|' || image_position || '|' || image_size_mm || '|' || image_hide_if_missing
FROM label_templates`)
	if want := []string{"Klein|1|0|3.0|t1|t2|none|20.0|1"}; !reflect.DeepEqual(got, want) {
		t.Errorf("template:\n got %v\nwant %v", got, want)
	}
	for _, q := range []string{
		"SELECT rowid FROM label_template_types",
		"SELECT rowid FROM label_field_attributes",
		"SELECT id FROM plant_types WHERE default_label_template_id = 1",
	} {
		if rows := queryStrings(t, db, q); len(rows) != 1 {
			t.Errorf("%s: got %d rows, want 1", q, len(rows))
		}
	}

	for _, q := range []string{
		`UPDATE label_templates SET image_position = 'top'`,
		`UPDATE label_templates SET image_size_mm = 4`,
		`UPDATE label_templates SET image_size_mm = 201`,
		`UPDATE label_templates SET image_hide_if_missing = 2`,
	} {
		if _, err := db.Exec(q); err == nil {
			t.Errorf("should fail: %s", q)
		}
	}
	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
}

// Migration 009 replaces columns and rows with right/bottom margins and allows image_position = 'top'.
func TestMigrate009LabelFlow(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)
	if err := migrateTo(ctx, db, "", 8); err != nil {
		t.Fatal(err)
	}

	// Custom format with fewer columns than would fit on the page (2 x 4 of 60 x 40 mm).
	mustExec(t, db, `
INSERT INTO sheet_formats (id, name, label_width_mm, label_height_mm, columns, rows, margin_top_mm, margin_left_mm, gap_x_mm, gap_y_mm, cut_marks)
VALUES (4, 'Schmal', 60, 40, 2, 4, 10, 10, 5, 5, 1);
INSERT INTO label_templates (id, name, sheet_format_id, applies_to_all, padding_mm, image_position, image_size_mm, image_hide_if_missing, created_at, updated_at)
VALUES (1, 'Klein', 1, 0, 3, 'left', 25, 0, 't1', 't2');
INSERT INTO label_template_types (template_id, plant_type_id) VALUES (1, 1);
INSERT INTO label_template_fields (id, template_id, sort_order, kind) VALUES (1, 1, 1, 'name'), (2, 1, 2, 'attribute');
INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (2, 10);
UPDATE plant_types SET default_label_template_id = 1 WHERE id = 1;`)

	if err := migrateTo(ctx, db, "", 9); err != nil {
		t.Fatalf("migrate to 009: %v", err)
	}

	// Old columns and rows fields are gone, new margin columns exist.
	cols := strings.Join(queryStrings(t, db, "SELECT name FROM pragma_table_info('sheet_formats') ORDER BY cid"), ",")
	if strings.Contains(cols, "columns") || strings.Contains(cols, "rows") || !strings.Contains(cols, "margin_right_mm") || !strings.Contains(cols, "margin_bottom_mm") {
		t.Errorf("sheet_formats columns: %s", cols)
	}

	// Verify computed grid matches the previous columns x rows for all formats (tolerance 0.02 mm).
	rows, err := db.Query(`
SELECT name, label_width_mm, label_height_mm, margin_left_mm, margin_right_mm, margin_top_mm, margin_bottom_mm, gap_x_mm, gap_y_mm
FROM sheet_formats ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	wantGrids := map[string]struct{ cols, rows int }{
		"3 x 8 (70 x 37 mm)":                  {3, 8},
		"3 x 7 (63,5 x 38,1 mm)":              {3, 7},
		"Zum Ausschneiden 2 x 5 (90 x 50 mm)": {2, 5},
		"Schmal":                              {2, 4},
	}
	for rows.Next() {
		var name string
		var w, h, ml, mr, mt, mb, gx, gy float64
		if err := rows.Scan(&name, &w, &h, &ml, &mr, &mt, &mb, &gx, &gy); err != nil {
			t.Fatal(err)
		}
		gotCols := int((210 - ml - mr + gx + 0.02) / (w + gx))
		gotRows := int((297 - mt - mb + gy + 0.02) / (h + gy))
		want, ok := wantGrids[name]
		if !ok {
			t.Errorf("unexpected format %q", name)
			continue
		}
		if gotCols != want.cols || gotRows != want.rows {
			t.Errorf("%s: got %dx%d (margins r=%.2f b=%.2f), want %dx%d", name, gotCols, gotRows, mr, mb, want.cols, want.rows)
		}
	}

	// Templates, fields, types and defaults remain intact.
	got := queryStrings(t, db, `
SELECT name || '|' || sheet_format_id || '|' || applies_to_all || '|' || padding_mm || '|' || created_at || '|' || updated_at
       || '|' || image_position || '|' || image_size_mm || '|' || image_hide_if_missing
FROM label_templates`)
	if want := []string{"Klein|1|0|3.0|t1|t2|left|25.0|0"}; !reflect.DeepEqual(got, want) {
		t.Errorf("template:\n got %v\nwant %v", got, want)
	}
	for _, q := range []string{
		"SELECT rowid FROM label_template_types",
		"SELECT rowid FROM label_field_attributes",
		"SELECT id FROM plant_types WHERE default_label_template_id = 1",
	} {
		if r := queryStrings(t, db, q); len(r) != 1 {
			t.Errorf("%s: got %d rows, want 1", q, len(r))
		}
	}

	// 'top' is allowed, unknown image positions and negative margins are rejected.
	mustExec(t, db, `UPDATE label_templates SET image_position = 'top'`)
	for _, q := range []string{
		`UPDATE label_templates SET image_position = 'bottom'`,
		`UPDATE sheet_formats SET margin_right_mm = -1 WHERE id = 1`,
		`UPDATE sheet_formats SET margin_bottom_mm = -1 WHERE id = 1`,
	} {
		if _, err := db.Exec(q); err == nil {
			t.Errorf("should fail: %s", q)
		}
	}
	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
}

// Migration 010 adds small additional images below the cover; existing templates keep them off.
func TestMigrate010LabelSmallImages(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)
	if err := migrateTo(ctx, db, "", 9); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, `
INSERT INTO label_templates (id, name, sheet_format_id, applies_to_all, padding_mm, image_position, image_size_mm, image_hide_if_missing, created_at, updated_at)
VALUES (1, 'Klein', 1, 0, 3, 'left', 25, 0, 't1', 't2');
INSERT INTO label_template_types (template_id, plant_type_id) VALUES (1, 1);
INSERT INTO label_template_fields (id, template_id, sort_order, kind) VALUES (1, 1, 1, 'name'), (2, 1, 2, 'attribute');
INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (2, 10);
UPDATE plant_types SET default_label_template_id = 1 WHERE id = 1;`)

	if err := migrateTo(ctx, db, "", 10); err != nil {
		t.Fatalf("migrate to 010: %v", err)
	}

	got := queryStrings(t, db, `
SELECT name || '|' || sheet_format_id || '|' || applies_to_all || '|' || padding_mm || '|' || created_at || '|' || updated_at
       || '|' || image_position || '|' || image_size_mm || '|' || image_hide_if_missing
       || '|' || small_image_count || '|' || small_image_size_mm
FROM label_templates`)
	if want := []string{"Klein|1|0|3.0|t1|t2|left|25.0|0|0|8.0"}; !reflect.DeepEqual(got, want) {
		t.Errorf("template:\n got %v\nwant %v", got, want)
	}
	for _, q := range []string{
		"SELECT rowid FROM label_template_types",
		"SELECT rowid FROM label_field_attributes",
		"SELECT id FROM plant_types WHERE default_label_template_id = 1",
	} {
		if r := queryStrings(t, db, q); len(r) != 1 {
			t.Errorf("%s: got %d rows, want 1", q, len(r))
		}
	}

	// Boundary values are allowed.
	mustExec(t, db, `UPDATE label_templates SET small_image_count = 5, small_image_size_mm = 30`)
	mustExec(t, db, `UPDATE label_templates SET small_image_count = 0, small_image_size_mm = 4`)

	// Out-of-range values are rejected.
	for _, q := range []string{
		`UPDATE label_templates SET small_image_count = -1`,
		`UPDATE label_templates SET small_image_count = 6`,
		`UPDATE label_templates SET small_image_size_mm = 3.9`,
		`UPDATE label_templates SET small_image_size_mm = 30.1`,
	} {
		if _, err := db.Exec(q); err == nil {
			t.Errorf("should fail: %s", q)
		}
	}
	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
}

// Migration 011 allows the field type months and must keep all columns with
// their options, values and label links.
func TestMigrate011MonthsField(t *testing.T) {
	ctx := context.Background()
	db := openRaw(t, filepath.Join(t.TempDir(), "gemuese.db"))
	if err := migrateTo(ctx, db, "", 6); err != nil {
		t.Fatal(err)
	}
	seedVersion6(t, db)
	if err := migrateTo(ctx, db, "", 10); err != nil {
		t.Fatal(err)
	}
	mustExec(t, db, `
INSERT INTO label_templates (id, name, sheet_format_id, created_at, updated_at) VALUES (1, 'Klein', 1, 't', 't');
INSERT INTO label_template_fields (id, template_id, sort_order, kind) VALUES (1, 1, 1, 'attribute');
INSERT INTO label_field_attributes (field_id, attribute_id) VALUES (1, 10), (1, 20);`)

	snapshots := []string{
		`SELECT id || '|' || plant_type_id || '|' || name || '|' || field_type || '|' || sort_order FROM attribute_definitions ORDER BY id`,
		`SELECT id || '|' || attribute_id || '|' || name FROM attribute_options ORDER BY id`,
		`SELECT id || '|' || entry_id || '|' || attribute_id || '|' || value || '|' || option_id FROM entry_attribute_values ORDER BY id`,
		`SELECT field_id || '|' || attribute_id FROM label_field_attributes ORDER BY attribute_id`,
	}
	before := make([][]string, len(snapshots))
	for i, q := range snapshots {
		if before[i] = queryStrings(t, db, q); len(before[i]) == 0 {
			t.Fatalf("no seed data for %s", q)
		}
	}

	insert := `INSERT INTO attribute_definitions (plant_type_id, name, field_type) VALUES (1, ?, ?)`
	if _, err := db.Exec(insert, "Aussaat", "months"); err == nil {
		t.Fatal("months should not be allowed before the migration")
	}
	if err := migrateTo(ctx, db, "", 11); err != nil {
		t.Fatalf("migrate to 011: %v", err)
	}

	for i, q := range snapshots {
		if after := queryStrings(t, db, q); !reflect.DeepEqual(after, before[i]) {
			t.Errorf("%s:\n got %v\nwant %v", q, after, before[i])
		}
	}

	mustExec(t, db, insert, "Aussaat", "months")
	if _, err := db.Exec(insert, "Anderes", "color"); err == nil {
		t.Error("unknown field types should still be rejected")
	}
	if _, err := db.Exec(insert, "farbe", "text"); err == nil {
		t.Error("duplicate names in a type should still be rejected")
	}
	if fk := queryStrings(t, db, "SELECT \"table\" FROM pragma_foreign_key_check"); len(fk) > 0 {
		t.Errorf("foreign key violations in %v", fk)
	}
	if res := queryStrings(t, db, "PRAGMA integrity_check"); len(res) != 1 || res[0] != "ok" {
		t.Errorf("integrity check: %v", res)
	}
}
