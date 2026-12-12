// Package database opens the SQLite database and keeps its schema up to date.
// It contains no business logic.
package database

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"path/filepath"

	// Registers the pure Go SQLite driver under the name "sqlite".
	_ "modernc.org/sqlite"
)

// DBTX is implemented by both *sql.DB and *sql.Tx.
// Repositories accept a DBTX so a service can run several repositories
// inside one transaction.
type DBTX interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// BackupDirName is the folder next to the database file that holds the
// automatic backups created before migrations.
const BackupDirName = "backups"

// Open opens the database file at path and applies all pending migrations.
// Before a migration changes an existing database, a backup is written to
// the folder BackupDirName next to the database file.
func Open(path string) (*sql.DB, error) {
	// The driver expects forward slashes in the file URI, also on Windows.
	dsn := "file:" + filepath.ToSlash(path) + "?" + pragmas()
	return open(dsn, filepath.Join(filepath.Dir(path), BackupDirName))
}

// OpenInMemory opens an empty in-memory database with all migrations applied.
// It is used by tests.
func OpenInMemory() (*sql.DB, error) {
	return open("file::memory:?"+pragmas(), "")
}

// open connects to dsn and migrates. backupDir is empty for in-memory databases.
func open(dsn, backupDir string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	// SQLite allows only one writer at a time. A single connection avoids
	// "database is locked" errors and keeps in-memory databases consistent,
	// because every new connection to :memory: would be a separate database.
	db.SetMaxOpenConns(1)

	if err := migrate(context.Background(), db, backupDir); err != nil {
		db.Close()
		return nil, err
	}

	return db, nil
}

// pragmas returns the settings applied to every new connection.
func pragmas() string {
	v := url.Values{}
	v.Add("_pragma", "foreign_keys(1)")    // enforce REFERENCES constraints
	v.Add("_pragma", "journal_mode(WAL)")  // better crash safety and performance
	v.Add("_pragma", "busy_timeout(5000)") // wait up to 5s instead of failing when busy
	return v.Encode()
}

// WithTx runs fn inside a transaction. The transaction is committed when fn
// returns nil and rolled back otherwise.
func WithTx(ctx context.Context, db *sql.DB, fn func(tx *sql.Tx) error) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}

	if err := fn(tx); err != nil {
		// The rollback error is ignored because the original error is more useful.
		_ = tx.Rollback()
		return err
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}
