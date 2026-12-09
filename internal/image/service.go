package image

import (
	"context"
	"fmt"
	"log"
	"path/filepath"
)

// Service is the API the frontend uses for importing and discarding images.
// Linking images to entries happens in the entry package when an entry is saved.
type Service struct {
	repo    *Repository
	storage *Storage
}

// NewService creates a service using repo for the database and storage for the files.
func NewService(repo *Repository, storage *Storage) *Service {
	return &Service{repo: repo, storage: storage}
}

// Import copies the dropped files into the images folder and registers them
// as unassigned images. They are linked to an entry once the entry is saved.
func (s *Service) Import(ctx context.Context, paths []string) (ImportResult, error) {
	result := ImportResult{Images: []Image{}, Errors: []string{}}

	for _, p := range paths {
		name, err := s.storage.Copy(p)
		if err != nil {
			result.Errors = append(result.Errors, fmt.Sprintf("%s: %v", filepath.Base(p), err))
			continue
		}

		img, err := s.repo.InsertUnassigned(ctx, name)
		if err != nil {
			// Keep file system and database in sync: remove the copy again.
			_ = s.storage.Remove(name)
			result.Errors = append(result.Errors, fmt.Sprintf("%s: konnte nicht gespeichert werden", filepath.Base(p)))
			continue
		}

		result.Images = append(result.Images, img)
	}

	return result, nil
}

// Discard removes images that were imported but whose entry was never saved,
// e.g. when the user cancels the form. Images of saved entries are not touched.
func (s *Service) Discard(ctx context.Context, ids []int64) error {
	return discard(ctx, s.repo, s.storage, ids)
}

// discard deletes unassigned image rows and their files.
func discard(ctx context.Context, repo *Repository, storage *Storage, ids []int64) error {
	if len(ids) == 0 {
		return nil
	}
	names, err := repo.DeleteUnassigned(ctx, ids)
	if err != nil {
		return err
	}
	return storage.RemoveAll(names)
}

// CleanupUnassigned runs at startup and removes leftovers, e.g. after a crash:
// images without an entry and files in the folder that the database does not know.
// It is a plain function instead of a Service method on purpose: Wails exposes
// every exported Service method to the frontend, and this one is for main.go only.
// Because images are copies, removing them never loses the user's originals.
func CleanupUnassigned(ctx context.Context, repo *Repository, storage *Storage) error {
	unassigned, err := repo.ListUnassigned(ctx)
	if err != nil {
		return err
	}
	ids := make([]int64, len(unassigned))
	for i, img := range unassigned {
		ids[i] = img.ID
	}
	if err := discard(ctx, repo, storage, ids); err != nil {
		return err
	}

	// Files without a database row can remain if the app stopped between copy and insert.
	known, err := repo.AllFilenames(ctx)
	if err != nil {
		return err
	}
	files, err := storage.List()
	if err != nil {
		return err
	}
	for _, f := range files {
		if !known[f] {
			if err := storage.Remove(f); err != nil {
				log.Printf("remove orphaned image %s: %v", f, err)
			}
		}
	}
	return nil
}
