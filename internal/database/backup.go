package database

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// keepBackups is how many automatic backups are kept; older ones are deleted.
const keepBackups = 10

// backupPrefix starts the file name of every automatic backup.
const backupPrefix = "gemuese.db.bak-"

// Backup writes a consistent copy of the database to dest.
// VACUUM INTO reads through the WAL file, so the copy contains all committed
// changes even while the app is running. dest must not exist yet.
func Backup(ctx context.Context, db *sql.DB, dest string) error {
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return fmt.Errorf("create backup directory: %w", err)
	}
	if _, err := db.ExecContext(ctx, "VACUUM INTO ?", dest); err != nil {
		return fmt.Errorf("backup database to %s: %w", dest, err)
	}
	return nil
}

// backupBeforeMigration creates an automatic backup in dir before pending
// migrations change the schema, e.g. backups/gemuese.db.bak-v3-20261212-175300.
// Afterwards only the newest keepBackups files are kept.
func backupBeforeMigration(ctx context.Context, db *sql.DB, dir string, version int) (string, error) {
	name := fmt.Sprintf("%sv%d-%s", backupPrefix, version, time.Now().Format("20060102-150405"))
	dest := filepath.Join(dir, name)
	if err := Backup(ctx, db, dest); err != nil {
		return "", err
	}
	// Old backups that could not be deleted are not a reason to stop the app.
	if err := pruneBackups(dir); err != nil {
		log.Printf("prune old backups: %v", err)
	}
	return dest, nil
}

// BackupNow writes an automatic backup with the given label (e.g. "import")
// next to the database file at dbPath and prunes old backups. It returns the
// path of the written backup.
func BackupNow(ctx context.Context, db *sql.DB, dbPath, label string) (string, error) {
	dir := filepath.Join(filepath.Dir(dbPath), BackupDirName)
	name := fmt.Sprintf("%s%s-%s", backupPrefix, label, time.Now().Format("20060102-150405"))
	dest := filepath.Join(dir, name)
	if err := Backup(ctx, db, dest); err != nil {
		return "", err
	}
	if err := pruneBackups(dir); err != nil {
		log.Printf("prune old backups: %v", err)
	}
	return dest, nil
}

// pruneBackups deletes the oldest automatic backups beyond keepBackups.
func pruneBackups(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}

	type backupFile struct {
		path    string
		modTime time.Time
	}
	var files []backupFile
	for _, e := range entries {
		if e.IsDir() || !strings.HasPrefix(e.Name(), backupPrefix) {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		files = append(files, backupFile{filepath.Join(dir, e.Name()), info.ModTime()})
	}
	if len(files) <= keepBackups {
		return nil
	}

	// Newest first; everything after the first keepBackups files is removed.
	sort.Slice(files, func(i, j int) bool { return files[i].modTime.After(files[j].modTime) })
	for _, f := range files[keepBackups:] {
		if err := os.Remove(f.path); err != nil {
			return err
		}
	}
	return nil
}
