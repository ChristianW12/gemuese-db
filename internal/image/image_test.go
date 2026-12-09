package image

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"gemuese-db/internal/database"
)

// writeFile creates a file with the given content in dir and returns its path.
func writeFile(t *testing.T, dir, name, content string) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCopyKeepsOriginal(t *testing.T) {
	src := writeFile(t, t.TempDir(), "Tomate.JPG", "fake image")
	st := NewStorage(t.TempDir())

	name, err := st.Copy(src)
	if err != nil {
		t.Fatal(err)
	}
	if !storedNamePattern.MatchString(name) {
		t.Errorf("unexpected stored name %q", name)
	}
	if _, err := os.Stat(src); err != nil {
		t.Error("original file must still exist after copying")
	}
}

func TestCopyRejectsUnsupportedFormat(t *testing.T) {
	src := writeFile(t, t.TempDir(), "notes.txt", "text")
	if _, err := NewStorage(t.TempDir()).Copy(src); err == nil {
		t.Fatal("expected an error for a .txt file")
	}
}

func TestHandlerRejectsInvalidNames(t *testing.T) {
	h := NewHandler(NewStorage(t.TempDir()))

	for _, path := range []string{
		"/images/../gemuese.db",
		"/images/..%2Fgemuese.db",
		"/images/abc.jpg",
		"/images/" + "0123456789abcdef0123456789abcdef.exe",
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusNotFound {
			t.Errorf("%s: got status %d, want 404", path, rec.Code)
		}
	}
}

func TestHandlerServesStoredFile(t *testing.T) {
	st := NewStorage(t.TempDir())
	name, err := st.Copy(writeFile(t, t.TempDir(), "a.png", "png data"))
	if err != nil {
		t.Fatal(err)
	}

	rec := httptest.NewRecorder()
	NewHandler(st).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, URLFor(name), nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "png data" {
		t.Fatalf("got status %d body %q", rec.Code, rec.Body.String())
	}
}

func TestImportDiscardAndCleanup(t *testing.T) {
	ctx := context.Background()
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	imagesDir := t.TempDir()
	st := NewStorage(imagesDir)
	repo := NewRepository(db)
	svc := NewService(repo, st)

	srcDir := t.TempDir()
	res, err := svc.Import(ctx, []string{
		writeFile(t, srcDir, "a.jpg", "a"),
		writeFile(t, srcDir, "b.png", "b"),
		writeFile(t, srcDir, "c.txt", "c"), // rejected
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Images) != 2 || len(res.Errors) != 1 {
		t.Fatalf("got %d images and %d errors, want 2 and 1", len(res.Images), len(res.Errors))
	}

	// Discarding the first image removes its row and file.
	if err := svc.Discard(ctx, []int64{res.Images[0].ID}); err != nil {
		t.Fatal(err)
	}
	if files, _ := st.List(); len(files) != 1 {
		t.Fatalf("got %d files after discard, want 1", len(files))
	}

	// A stray file without a database row, plus the remaining unassigned image,
	// are both removed by the cleanup.
	writeFile(t, imagesDir, "0123456789abcdef0123456789abcdef.jpg", "stray")
	if err := CleanupUnassigned(ctx, repo, st); err != nil {
		t.Fatal(err)
	}
	if files, _ := st.List(); len(files) != 0 {
		t.Fatalf("got %d files after cleanup, want 0", len(files))
	}
}
