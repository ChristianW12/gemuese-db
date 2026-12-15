// Package update checks GitHub for a newer release of the app and installs it.
//
// The app only looks at its own public repository and downloads the finished
// program from the release. A new version is never installed unasked: the
// frontend calls Check at startup and Install only after the user confirms.
// The program file is swapped on disk; the new version runs at the next start.
package update

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"sync/atomic"
	"time"
)

const (
	apiBase = "https://api.github.com"
	repo    = "ChristianW12/gemuese-db"

	checkTimeout    = 15 * time.Second
	downloadTimeout = 10 * time.Minute
)

// Info tells the frontend whether a newer version exists.
type Info struct {
	Available bool   `json:"available"`
	Version   string `json:"version"` // newest release, e.g. "v0.3.0"
	Current   string `json:"current"` // the running version, "dev" for local builds
	Notes     string `json:"notes"`   // release description
}

// Service is the API the frontend uses for updates.
// Error messages are German because they are shown to the user.
type Service struct {
	baseURL   string
	current   string
	exePath   string
	assetName string // program file in the release for this system; empty = unsupported
	client    *http.Client

	busy      sync.Mutex  // only one install at a time
	installed atomic.Bool // after an install, the next one waits for a restart
}

// NewService creates the service for the running program. current is the
// version set at build time ("dev" for local builds, which never update).
func NewService(current string) *Service {
	s := &Service{baseURL: apiBase, current: current, client: http.DefaultClient}
	if exe, err := executablePath(); err == nil {
		s.exePath = exe
	}
	s.assetName = assetName(runtime.GOOS, runtime.GOARCH)
	return s
}

// executablePath returns the path of the running program file.
func executablePath() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.EvalSymlinks(exe)
}

// CleanupLeftovers removes files an earlier update left next to the program.
// Call it once at startup; a failure is not critical.
func CleanupLeftovers() error {
	exe, err := executablePath()
	if err != nil {
		return err
	}
	return cleanup(exe)
}

// check asks GitHub and reports the newest release and whether it is newer.
func (s *Service) check(ctx context.Context) (release, bool, error) {
	rel, err := s.latest(ctx)
	if err != nil {
		return release{}, false, err
	}
	newer, err := isNewer(rel.TagName, s.current)
	return rel, newer, err
}

// canUpdate is false for local builds, unsupported systems and after an install.
func (s *Service) canUpdate() bool {
	return s.current != "dev" && s.assetName != "" && !s.installed.Load()
}

// Check looks for a newer release. Having no release yet is not an error.
func (s *Service) Check(ctx context.Context) (Info, error) {
	info := Info{Current: s.current}
	if !s.canUpdate() {
		return info, nil
	}

	ctx, cancel := context.WithTimeout(ctx, checkTimeout)
	defer cancel()
	rel, newer, err := s.check(ctx)
	if errors.Is(err, errNoRelease) {
		return info, nil
	}
	if err != nil {
		return info, err
	}
	info.Version = rel.TagName
	info.Notes = rel.Body
	info.Available = newer
	return info, nil
}

// Install downloads the newest release, checks its checksum and replaces the
// program file. The running app is not touched; the new version starts the
// next time the app is opened.
func (s *Service) Install(ctx context.Context) error {
	if !s.busy.TryLock() {
		return errors.New("Ein Update läuft bereits")
	}
	defer s.busy.Unlock()

	if s.installed.Load() {
		return errors.New("Das Update ist bereits installiert. Bitte die App neu starten.")
	}
	if s.current == "dev" || s.assetName == "" || s.exePath == "" {
		return errors.New("Diese Version kann sich nicht selbst aktualisieren")
	}

	ctx, cancel := context.WithTimeout(ctx, downloadTimeout)
	defer cancel()

	rel, newer, err := s.check(ctx)
	if err != nil {
		return err
	}
	if !newer {
		return errors.New("Es ist kein neueres Update verfügbar")
	}
	program, ok := rel.asset(s.assetName)
	sum, okSum := rel.asset(checksumAsset)
	if !ok || !okSum {
		return fmt.Errorf("Im Release %s fehlen die Programm- oder die Prüfsummen-Datei", rel.TagName)
	}

	wantSum, err := s.fetchChecksum(ctx, sum.URL, s.assetName)
	if err != nil {
		return err
	}
	// Next to the program file, because a rename only works on the same drive.
	newFile := s.exePath + ".new"
	if err := s.download(ctx, program.URL, newFile, wantSum); err != nil {
		return err
	}
	if err := swap(s.exePath, newFile); err != nil {
		return err
	}
	s.installed.Store(true)
	return nil
}
