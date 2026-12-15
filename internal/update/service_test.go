package update

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

const (
	oldProgram = "old program"
	newProgram = "new program"
	testAsset  = "gemuese-db-windows-amd64.exe"
)

// fakeGitHub plays GitHub: the release list, the program and its checksum.
type fakeGitHub struct {
	*httptest.Server
	hits    atomic.Int32 // requests to the release API
	tag     string       // newest release; empty = no release published
	program string
	sum     string // checksum file content
}

func sha(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func newFakeGitHub(t *testing.T, tag string) *fakeGitHub {
	t.Helper()
	f := &fakeGitHub{tag: tag, program: newProgram}
	// Like the release workflow: one line per built program, all in one file.
	f.sum = sha("a linux program") + "  gemuese-db-linux-amd64\n" + sha(f.program) + "  " + testAsset + "\n"

	mux := http.NewServeMux()
	mux.HandleFunc("/repos/"+repo+"/releases/latest", func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		if r.Header.Get("User-Agent") == "" {
			http.Error(w, "User-Agent required", http.StatusForbidden)
			return
		}
		if f.tag == "" {
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{
			"tag_name": f.tag,
			"body":     "Neue Funktionen",
			"assets": []map[string]string{
				{"name": testAsset, "browser_download_url": f.URL + "/download/program"},
				{"name": checksumAsset, "browser_download_url": f.URL + "/download/sum"},
			},
		})
	})
	mux.HandleFunc("/download/program", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, f.program)
	})
	mux.HandleFunc("/download/sum", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, f.sum)
	})
	f.Server = httptest.NewServer(mux)
	t.Cleanup(f.Close)
	return f
}

// newTestService creates a service on a program file in a temp folder.
func newTestService(t *testing.T, f *fakeGitHub, current string) (*Service, string) {
	t.Helper()
	exe := filepath.Join(t.TempDir(), "gemuese-db.exe")
	if err := os.WriteFile(exe, []byte(oldProgram), 0o755); err != nil {
		t.Fatal(err)
	}
	return &Service{
		baseURL:   f.URL,
		current:   current,
		exePath:   exe,
		assetName: testAsset,
		client:    f.Client(),
	}, exe
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func TestCheckFindsNewerRelease(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	s, _ := newTestService(t, f, "v0.2.0")

	info, err := s.Check(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !info.Available || info.Version != "v0.3.0" || info.Current != "v0.2.0" || info.Notes != "Neue Funktionen" {
		t.Errorf("got %+v", info)
	}
}

func TestCheckIgnoresSameOrOlderRelease(t *testing.T) {
	for _, tag := range []string{"v0.2.0", "v0.1.0"} {
		f := newFakeGitHub(t, tag)
		s, _ := newTestService(t, f, "v0.2.0")
		info, err := s.Check(t.Context())
		if err != nil || info.Available {
			t.Errorf("release %s: got %+v (%v), want no update", tag, info, err)
		}
	}
}

func TestCheckSkipsLocalBuildsWithoutAskingGitHub(t *testing.T) {
	f := newFakeGitHub(t, "v9.0.0")
	s, _ := newTestService(t, f, "dev")
	info, err := s.Check(t.Context())
	if err != nil || info.Available || info.Current != "dev" {
		t.Errorf("got %+v (%v)", info, err)
	}
	if f.hits.Load() != 0 {
		t.Error("a dev build must not contact GitHub")
	}
}

func TestCheckWithoutAnyReleaseIsNotAnError(t *testing.T) {
	f := newFakeGitHub(t, "")
	s, _ := newTestService(t, f, "v0.2.0")
	info, err := s.Check(t.Context())
	if err != nil || info.Available {
		t.Errorf("got %+v (%v)", info, err)
	}
}

func TestCheckReportsUnreachableGitHub(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	s, _ := newTestService(t, f, "v0.2.0")
	f.Close()
	if _, err := s.Check(t.Context()); err == nil {
		t.Error("expected an error")
	}
}

func TestInstallReplacesProgramAndKeepsOldFile(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	s, exe := newTestService(t, f, "v0.2.0")

	if err := s.Install(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := readFile(t, exe); got != newProgram {
		t.Errorf("program file: got %q, want the new version", got)
	}
	// The running version is moved aside, not deleted.
	if got := readFile(t, exe+".old"); got != oldProgram {
		t.Errorf(".old file: got %q", got)
	}
	if exists(exe + ".new") {
		t.Error("the temporary .new file was not cleaned up")
	}

	// Until the app is restarted there is nothing more to update.
	info, err := s.Check(t.Context())
	if err != nil || info.Available {
		t.Errorf("after install: got %+v (%v)", info, err)
	}
	if err := s.Install(t.Context()); err == nil {
		t.Error("a second install before the restart must be refused")
	}
}

func TestInstallRejectsWrongChecksum(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	f.sum = sha("something else") + "  " + testAsset + "\n"
	s, exe := newTestService(t, f, "v0.2.0")

	err := s.Install(t.Context())
	if err == nil || !strings.Contains(err.Error(), "Prüfsumme") {
		t.Fatalf("got %v, want a checksum error", err)
	}
	if got := readFile(t, exe); got != oldProgram {
		t.Errorf("program file was changed: %q", got)
	}
	if exists(exe+".new") || exists(exe+".old") {
		t.Error("a failed install left files behind")
	}
}

func TestInstallRejectsBrokenChecksumFile(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	f.sum = "not a hash"
	s, exe := newTestService(t, f, "v0.2.0")
	if err := s.Install(t.Context()); err == nil {
		t.Fatal("expected an error")
	}
	if readFile(t, exe) != oldProgram || exists(exe+".new") {
		t.Error("a failed install must change nothing")
	}
}

func TestInstallNeedsAChecksumLineForItsFile(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	f.sum = sha(newProgram) + "  gemuese-db-linux-amd64\n" // none for the Windows file
	s, exe := newTestService(t, f, "v0.2.0")
	err := s.Install(t.Context())
	if err == nil || !strings.Contains(err.Error(), "fehlt ein Eintrag") {
		t.Fatalf("got %v, want a missing-entry error", err)
	}
	if readFile(t, exe) != oldProgram || exists(exe+".new") {
		t.Error("a failed install must change nothing")
	}
}

func TestInstallAcceptsWindowsLineEndingsAndBinaryMarker(t *testing.T) {
	f := newFakeGitHub(t, "v0.3.0")
	f.sum = sha(newProgram) + " *" + testAsset + "\r\n"
	s, exe := newTestService(t, f, "v0.2.0")
	if err := s.Install(t.Context()); err != nil {
		t.Fatal(err)
	}
	if readFile(t, exe) != newProgram {
		t.Error("the new version was not installed")
	}
}

func TestAssetNameMatchesTheReleaseWorkflow(t *testing.T) {
	tests := []struct{ goos, goarch, want string }{
		{"windows", "amd64", "gemuese-db-windows-amd64.exe"},
		{"linux", "amd64", "gemuese-db-linux-amd64"},
		{"windows", "arm64", ""}, // not built, so no updates
		{"darwin", "amd64", ""},
	}
	for _, tt := range tests {
		if got := assetName(tt.goos, tt.goarch); got != tt.want {
			t.Errorf("assetName(%s, %s) = %q, want %q", tt.goos, tt.goarch, got, tt.want)
		}
	}
}

func TestInstallRefusesWithoutNewerRelease(t *testing.T) {
	f := newFakeGitHub(t, "v0.2.0")
	s, exe := newTestService(t, f, "v0.2.0")
	if err := s.Install(t.Context()); err == nil {
		t.Error("expected an error")
	}
	if readFile(t, exe) != oldProgram {
		t.Error("program file was changed")
	}
}

func TestInstallRefusesLocalBuilds(t *testing.T) {
	f := newFakeGitHub(t, "v9.0.0")
	s, exe := newTestService(t, f, "dev")
	if err := s.Install(t.Context()); err == nil {
		t.Error("expected an error")
	}
	if readFile(t, exe) != oldProgram {
		t.Error("program file was changed")
	}
}

func TestSwapRollsBackWhenNewFileIsMissing(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "gemuese-db.exe")
	if err := os.WriteFile(exe, []byte(oldProgram), 0o755); err != nil {
		t.Fatal(err)
	}
	// The second step cannot work without the new file.
	if err := swap(exe, exe+".new"); err == nil {
		t.Fatal("expected an error")
	}
	if got := readFile(t, exe); got != oldProgram {
		t.Errorf("the old program must be back in place, got %q", got)
	}
	if exists(exe + ".old") {
		t.Error("the .old file should have been moved back")
	}
}

func TestCleanupRemovesLeftoversAndIgnoresMissingFiles(t *testing.T) {
	exe := filepath.Join(t.TempDir(), "gemuese-db.exe")
	if err := cleanup(exe); err != nil {
		t.Errorf("nothing to clean up must not fail: %v", err)
	}
	os.WriteFile(exe+".old", []byte("x"), 0o644)
	os.WriteFile(exe+".new", []byte("x"), 0o644)
	if err := cleanup(exe); err != nil {
		t.Fatal(err)
	}
	if exists(exe+".old") || exists(exe+".new") {
		t.Error("leftovers were not removed")
	}
}
