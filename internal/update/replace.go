package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
)

// maxDownload caps the size of the downloaded program.
const maxDownload = 300 << 20

// fetchChecksum reads the checksum file of the release and returns the SHA-256
// value of the file called name. Each line has the form "<hash>  <file name>".
func (s *Service) fetchChecksum(ctx context.Context, url, name string) (string, error) {
	req, err := newRequest(ctx, url, "application/octet-stream")
	if err != nil {
		return "", err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return "", fmt.Errorf("Prüfsumme konnte nicht geladen werden: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Prüfsumme konnte nicht geladen werden (Status %d)", resp.StatusCode)
	}

	text, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return "", err
	}
	for _, line := range strings.Split(string(text), "\n") {
		fields := strings.Fields(line)
		// "*" in front of the name marks binary mode in sha256sum output.
		if len(fields) != 2 || strings.TrimPrefix(fields[1], "*") != name {
			continue
		}
		if _, err := hex.DecodeString(fields[0]); err != nil || len(fields[0]) != sha256.Size*2 {
			return "", errors.New("Die Prüfsummen-Datei hat ein unbekanntes Format")
		}
		return fields[0], nil
	}
	return "", fmt.Errorf("In der Prüfsummen-Datei fehlt ein Eintrag für %s", name)
}

// download saves the file at url to dest and checks its SHA-256 sum while
// writing. On any problem dest is removed again, so no half-finished file stays.
func (s *Service) download(ctx context.Context, url, dest, wantSum string) error {
	req, err := newRequest(ctx, url, "application/octet-stream")
	if err != nil {
		return err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return fmt.Errorf("Der Download ist fehlgeschlagen: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("Der Download ist fehlgeschlagen (Status %d)", resp.StatusCode)
	}

	f, err := os.OpenFile(dest, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return fmt.Errorf("Die neue Version konnte nicht gespeichert werden: %w", err)
	}

	// The hash is built while the file is written, so it is read only once.
	hash := sha256.New()
	n, copyErr := io.Copy(io.MultiWriter(f, hash), io.LimitReader(resp.Body, maxDownload+1))
	closeErr := f.Close()

	switch {
	case copyErr != nil:
		os.Remove(dest)
		return fmt.Errorf("Der Download ist fehlgeschlagen: %w", copyErr)
	case closeErr != nil:
		os.Remove(dest)
		return fmt.Errorf("Die neue Version konnte nicht gespeichert werden: %w", closeErr)
	case n > maxDownload:
		os.Remove(dest)
		return errors.New("Die heruntergeladene Datei ist unerwartet groß")
	case !strings.EqualFold(hex.EncodeToString(hash.Sum(nil)), wantSum):
		os.Remove(dest)
		return errors.New("Die Prüfsumme der heruntergeladenen Datei stimmt nicht. Das Update wurde nicht installiert.")
	}
	return nil
}

// swap puts newFile in place of exe. A running program cannot be overwritten
// on Windows, but it can be renamed: the old file moves aside to "<exe>.old"
// and keeps running, the new file takes its name. If the second step fails, the
// old file is moved back, so the app is never left without its program file.
func swap(exe, newFile string) error {
	old := exe + ".old"
	// A leftover from an earlier update; fails silently while still in use.
	os.Remove(old)

	if err := os.Rename(exe, old); err != nil {
		os.Remove(newFile)
		return fmt.Errorf("Die laufende Version konnte nicht beiseitegelegt werden: %w", err)
	}
	if err := os.Rename(newFile, exe); err != nil {
		if rollbackErr := os.Rename(old, exe); rollbackErr != nil {
			return fmt.Errorf("Die neue Version konnte nicht eingesetzt werden (%v) und die alte nicht zurückgelegt werden: %w", err, rollbackErr)
		}
		os.Remove(newFile)
		return fmt.Errorf("Die neue Version konnte nicht eingesetzt werden: %w", err)
	}
	return nil
}

// cleanup removes the files an earlier update left next to the program.
func cleanup(exe string) error {
	var errs []error
	for _, suffix := range []string{".old", ".new"} {
		if err := os.Remove(exe + suffix); err != nil && !errors.Is(err, os.ErrNotExist) {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
