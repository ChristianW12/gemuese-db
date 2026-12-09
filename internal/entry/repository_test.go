package entry

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"gemuese-db/internal/catalog"
	"gemuese-db/internal/database"
	"gemuese-db/internal/image"
)

// fixture bundles everything a test needs.
type fixture struct {
	ctx     context.Context
	svc     *Service
	images  *image.Service
	catalog *catalog.Service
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
	return fixture{
		ctx:     context.Background(),
		svc:     NewService(db, NewRepository(db), imgRepo, st),
		images:  image.NewService(imgRepo, st),
		catalog: catalog.NewService(catalog.NewRepository(db)),
		storage: st,
	}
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

func TestCreateWithCatalogAndImages(t *testing.T) {
	f := newFixture(t)

	color, err := f.catalog.Create(f.ctx, catalog.KindColor, "Rot")
	if err != nil {
		t.Fatal(err)
	}
	ids := f.importImages(t, 2)

	e, err := f.svc.Create(f.ctx, Input{Name: " Tomate ", ColorID: &color.ID, ImageIDs: ids})
	if err != nil {
		t.Fatal(err)
	}

	if e.Name != "Tomate" {
		t.Errorf("name: got %q", e.Name)
	}
	if e.Color == nil || e.Color.Name != "Rot" {
		t.Errorf("color: got %+v", e.Color)
	}
	if e.Variety != nil {
		t.Errorf("variety should be nil, got %+v", e.Variety)
	}
	if len(e.Images) != 2 || !e.Images[0].IsCover || e.Images[0].ID != ids[0] {
		t.Errorf("first image should be the cover: %+v", e.Images)
	}
}

func TestCreateRequiresName(t *testing.T) {
	f := newFixture(t)
	if _, err := f.svc.Create(f.ctx, Input{Name: "  "}); err == nil {
		t.Fatal("expected an error for an empty name")
	}
}

func TestUpdateChangesCoverAndRemovesImages(t *testing.T) {
	f := newFixture(t)
	ids := f.importImages(t, 3)

	e, err := f.svc.Create(f.ctx, Input{Name: "Zucchini", ImageIDs: ids})
	if err != nil {
		t.Fatal(err)
	}

	// Keep only images 2 and 3 and make image 3 the cover.
	e, err = f.svc.Update(f.ctx, e.ID, Input{Name: "Zucchini", ImageIDs: ids[1:], CoverImageID: &ids[2]})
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

func TestDeleteRemovesImageFiles(t *testing.T) {
	f := newFixture(t)
	ids := f.importImages(t, 2)

	e, err := f.svc.Create(f.ctx, Input{Name: "Apfel", ImageIDs: ids})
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
}

func TestCannotTakeImagesOfOtherEntry(t *testing.T) {
	f := newFixture(t)
	ids := f.importImages(t, 1)

	if _, err := f.svc.Create(f.ctx, Input{Name: "Erste", ImageIDs: ids}); err != nil {
		t.Fatal(err)
	}
	// The second entry must not be able to steal the image; the whole save is rolled back.
	if _, err := f.svc.Create(f.ctx, Input{Name: "Zweite", ImageIDs: ids}); err == nil {
		t.Fatal("expected an error when linking another entry's image")
	}
	if list, _ := f.svc.List(f.ctx); len(list) != 1 {
		t.Errorf("got %d entries, want 1 (failed create must be rolled back)", len(list))
	}
}

func TestListShowsCoverAndCount(t *testing.T) {
	f := newFixture(t)
	ids := f.importImages(t, 2)

	if _, err := f.svc.Create(f.ctx, Input{Name: "Birne", ImageIDs: ids, CoverImageID: &ids[1]}); err != nil {
		t.Fatal(err)
	}
	list, err := f.svc.List(f.ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].ImageCount != 2 || list[0].CoverURL == "" {
		t.Fatalf("unexpected summary: %+v", list)
	}
}
