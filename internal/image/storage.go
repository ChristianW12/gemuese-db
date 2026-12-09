package image

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// MaxFileSize is the largest accepted image (25 MB).
const MaxFileSize = 25 << 20

// allowedExtensions lists the accepted image formats.
var allowedExtensions = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
	".gif":  true,
}

// storedNamePattern matches the names this package generates: 32 hex characters
// plus an allowed extension. Everything else is rejected when reading or deleting,
// so no path outside the images folder can ever be accessed.
var storedNamePattern = regexp.MustCompile(`^[0-9a-f]{32}\.(jpg|jpeg|png|webp|gif)$`)

// Storage handles the image files inside the images folder.
type Storage struct {
	dir string
}

// NewStorage creates a storage for the given images folder.
func NewStorage(dir string) *Storage {
	return &Storage{dir: dir}
}

// Copy copies the file at src into the images folder under a new random name
// and returns that name. The original file is left untouched.
func (s *Storage) Copy(src string) (string, error) {
	ext := strings.ToLower(filepath.Ext(src))
	if !allowedExtensions[ext] {
		return "", errors.New("Dateiformat wird nicht unterstützt (erlaubt: JPG, PNG, WebP, GIF)")
	}

	info, err := os.Stat(src)
	if err != nil {
		return "", errors.New("Datei nicht gefunden")
	}
	if !info.Mode().IsRegular() {
		return "", errors.New("Ist keine Datei")
	}
	if info.Size() > MaxFileSize {
		return "", fmt.Errorf("Datei ist größer als %d MB", MaxFileSize>>20)
	}

	name, err := randomName(ext)
	if err != nil {
		return "", err
	}

	if err := copyFile(src, filepath.Join(s.dir, name)); err != nil {
		return "", fmt.Errorf("Datei konnte nicht kopiert werden: %w", err)
	}
	return name, nil
}

// Remove deletes a stored file. A file that is already gone is not an error.
func (s *Storage) Remove(name string) error {
	if !storedNamePattern.MatchString(name) {
		return fmt.Errorf("invalid image name %q", name)
	}
	err := os.Remove(filepath.Join(s.dir, name))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// RemoveAll deletes several files and returns the first error, but always tries all.
func (s *Storage) RemoveAll(names []string) error {
	var first error
	for _, n := range names {
		if err := s.Remove(n); err != nil && first == nil {
			first = err
		}
	}
	return first
}

// Path returns the full path of a stored file, or false if the name is invalid.
func (s *Storage) Path(name string) (string, bool) {
	if !storedNamePattern.MatchString(name) {
		return "", false
	}
	return filepath.Join(s.dir, name), true
}

// List returns the names of all stored files that look like generated names.
func (s *Storage) List() ([]string, error) {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && storedNamePattern.MatchString(e.Name()) {
			names = append(names, e.Name())
		}
	}
	return names, nil
}

// randomName creates a unique file name like 3f9a...c1.jpg (128 random bits).
func randomName(ext string) (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b) + ext, nil
}

// copyFile writes src to a temporary file first and renames it afterwards.
// This way an interrupted copy never leaves a half-written image behind.
func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	tmp := dst + ".tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}

	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		os.Remove(tmp)
		return err
	}
	if err := out.Close(); err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dst)
}
