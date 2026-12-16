package database

import (
	"context"
	"database/sql"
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

	for _, table := range []string{"plant_types", "attribute_definitions", "attribute_options", "entry_attribute_values", "entries", "images"} {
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
	if err := Migrate(context.Background(), db); err == nil {
		t.Fatal("expected an error for a schema version newer than the app")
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
