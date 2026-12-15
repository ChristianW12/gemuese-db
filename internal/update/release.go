package update

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
)

// errNoRelease means the repository has no published release yet.
var errNoRelease = errors.New("no release published")

// release is the part of GitHub's "latest release" answer the updater needs.
type release struct {
	TagName string  `json:"tag_name"`
	Body    string  `json:"body"`
	Assets  []asset `json:"assets"`
}

type asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
}

// checksumAsset is the release file with the SHA-256 sums of all program files,
// one line "<hash>  <file name>" per file, as written by the release workflow.
const checksumAsset = "checksums.sha256"

// assetName is the name of the program file in a release for this system, as
// published by the release workflow. It is empty when no file is built for the
// system, which turns updating off.
func assetName(goos, goarch string) string {
	if goarch != "amd64" {
		return ""
	}
	switch goos {
	case "windows":
		return "gemuese-db-windows-amd64.exe"
	case "linux":
		return "gemuese-db-linux-amd64"
	}
	return ""
}

// asset returns the release file with the given name.
func (r release) asset(name string) (asset, bool) {
	for _, a := range r.Assets {
		if a.Name == name {
			return a, true
		}
	}
	return asset{}, false
}

// newRequest builds a GET request. GitHub requires a User-Agent header.
func newRequest(ctx context.Context, url, accept string) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", accept)
	req.Header.Set("User-Agent", "gemuese-db")
	return req, nil
}

// latest asks GitHub for the newest published release. The repository is
// public, so no login is needed. Drafts and pre-releases are not returned.
func (s *Service) latest(ctx context.Context) (release, error) {
	url := fmt.Sprintf("%s/repos/%s/releases/latest", s.baseURL, repo)
	req, err := newRequest(ctx, url, "application/vnd.github+json")
	if err != nil {
		return release{}, err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return release{}, fmt.Errorf("Keine Verbindung zu GitHub: %w", err)
	}
	defer resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusNotFound:
		return release{}, errNoRelease
	default:
		return release{}, fmt.Errorf("GitHub antwortet mit Status %d", resp.StatusCode)
	}

	var r release
	if err := json.NewDecoder(resp.Body).Decode(&r); err != nil {
		return release{}, fmt.Errorf("Antwort von GitHub nicht lesbar: %w", err)
	}
	return r, nil
}
