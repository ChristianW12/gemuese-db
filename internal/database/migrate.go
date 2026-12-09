package database

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"sort"
	"strconv"
	"strings"
)

// The SQL files are compiled into the binary, so no files need to be shipped.
//
//go:embed migrations/*.sql
var migrationFiles embed.FS

// migration is a single numbered SQL file, e.g. 002_entries.sql has version 2.
type migration struct {
	version int
	name    string
	sql     string
}

// Migrate brings the schema up to the newest version.
// The current version is stored in SQLite's built-in PRAGMA user_version.
// Already applied migrations must never be changed; add a new file instead.
func Migrate(ctx context.Context, db *sql.DB) error {
	migrations, err := loadMigrations()
	if err != nil {
		return err
	}

	var current int
	if err := db.QueryRowContext(ctx, "PRAGMA user_version").Scan(&current); err != nil {
		return fmt.Errorf("read schema version: %w", err)
	}

	// A database created by a newer app version must not be opened by an older
	// one, because the older app does not know the newer schema.
	latest := 0
	if len(migrations) > 0 {
		latest = migrations[len(migrations)-1].version
	}
	if current > latest {
		return fmt.Errorf("database schema version %d is newer than this app supports (%d); please update the app", current, latest)
	}

	for _, m := range migrations {
		if m.version <= current {
			continue // already applied
		}

		// Each migration runs in its own transaction: it is applied completely or not at all.
		err := WithTx(ctx, db, func(tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, m.sql); err != nil {
				return err
			}
			// PRAGMA does not support placeholders; version is an int, so this is safe.
			_, err := tx.ExecContext(ctx, fmt.Sprintf("PRAGMA user_version = %d", m.version))
			return err
		})
		if err != nil {
			return fmt.Errorf("apply migration %s: %w", m.name, err)
		}
	}

	return nil
}

// loadMigrations reads all embedded SQL files and sorts them by version.
func loadMigrations() ([]migration, error) {
	entries, err := fs.ReadDir(migrationFiles, "migrations")
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}

	var migrations []migration
	for _, e := range entries {
		name := e.Name()

		// The version is the number before the first underscore.
		prefix, _, ok := strings.Cut(name, "_")
		if !ok {
			return nil, fmt.Errorf("migration %s: name must look like 001_description.sql", name)
		}
		version, err := strconv.Atoi(prefix)
		if err != nil {
			return nil, fmt.Errorf("migration %s: invalid version number: %w", name, err)
		}

		content, err := fs.ReadFile(migrationFiles, "migrations/"+name)
		if err != nil {
			return nil, fmt.Errorf("read migration %s: %w", name, err)
		}

		migrations = append(migrations, migration{version: version, name: name, sql: string(content)})
	}

	sort.Slice(migrations, func(i, j int) bool { return migrations[i].version < migrations[j].version })

	// Duplicate numbers would make the order ambiguous.
	for i := 1; i < len(migrations); i++ {
		if migrations[i].version == migrations[i-1].version {
			return nil, fmt.Errorf("duplicate migration version %d", migrations[i].version)
		}
	}

	return migrations, nil
}
