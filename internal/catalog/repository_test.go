package catalog

import (
	"context"
	"errors"
	"testing"

	"gemuese-db/internal/database"
)

// newTestService returns a service backed by a fresh in-memory database.
func newTestService(t *testing.T) (*Service, *Repository) {
	t.Helper()
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })

	repo := NewRepository(db)
	return NewService(repo), repo
}

func TestCreateAndList(t *testing.T) {
	ctx := context.Background()
	_, repo := newTestService(t)

	for _, name := range []string{"Rot", "gelb", "Grün"} {
		if _, err := repo.Create(ctx, KindColor, name); err != nil {
			t.Fatal(err)
		}
	}

	items, err := repo.List(ctx, KindColor)
	if err != nil {
		t.Fatal(err)
	}

	// Sorting ignores case: gelb, Grün, Rot.
	want := []string{"gelb", "Grün", "Rot"}
	if len(items) != len(want) {
		t.Fatalf("got %d items, want %d", len(items), len(want))
	}
	for i, it := range items {
		if it.Name != want[i] {
			t.Errorf("item %d: got %q, want %q", i, it.Name, want[i])
		}
	}
}

func TestCreateDuplicateIgnoresCase(t *testing.T) {
	ctx := context.Background()
	_, repo := newTestService(t)

	if _, err := repo.Create(ctx, KindGenus, "Solanum"); err != nil {
		t.Fatal(err)
	}
	_, err := repo.Create(ctx, KindGenus, "solanum")
	if !errors.Is(err, ErrDuplicate) {
		t.Fatalf("got %v, want ErrDuplicate", err)
	}
}

func TestServiceRejectsEmptyName(t *testing.T) {
	svc, _ := newTestService(t)
	if _, err := svc.Create(context.Background(), KindVariety, "   "); err == nil {
		t.Fatal("expected an error for an empty name")
	}
}

func TestServiceTrimsName(t *testing.T) {
	svc, _ := newTestService(t)
	item, err := svc.Create(context.Background(), KindVariety, "  Ochsenherz  ")
	if err != nil {
		t.Fatal(err)
	}
	if item.Name != "Ochsenherz" {
		t.Errorf("got %q, want %q", item.Name, "Ochsenherz")
	}
}

func TestDeleteBlockedWhileUsed(t *testing.T) {
	ctx := context.Background()
	svc, repo := newTestService(t)

	color, err := repo.Create(ctx, KindColor, "Rot")
	if err != nil {
		t.Fatal(err)
	}

	// Insert an entry that uses the color directly via SQL.
	_, err = repo.db.ExecContext(ctx,
		`INSERT INTO entries (name, color_id, created_at, updated_at) VALUES ('Tomate', ?, '', '')`, color.ID)
	if err != nil {
		t.Fatal(err)
	}

	if err := svc.Delete(ctx, KindColor, color.ID); err == nil {
		t.Fatal("expected delete to be rejected while the color is used")
	}
}

func TestUnknownKind(t *testing.T) {
	_, repo := newTestService(t)
	if _, err := repo.List(context.Background(), Kind("entries; DROP TABLE entries")); err == nil {
		t.Fatal("expected an error for an unknown kind")
	}
}
