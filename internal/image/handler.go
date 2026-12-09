package image

import (
	"net/http"
	"strings"
)

// Handler delivers stored image files under /images/<name>.
// main.go plugs it into the Wails asset server, so <img src="/images/..."> works.
type Handler struct {
	storage *Storage
}

// NewHandler creates a handler serving files from storage.
func NewHandler(storage *Storage) *Handler {
	return &Handler{storage: storage}
}

// ServeHTTP answers GET and HEAD requests for a single image file.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Storage.Path validates the name strictly (hex + extension), which rules
	// out "..", slashes and any other attempt to read files outside the folder.
	name := strings.TrimPrefix(r.URL.Path, URLPrefix)
	path, ok := h.storage.Path(name)
	if !ok {
		http.NotFound(w, r)
		return
	}

	// File names are random and never reused, so the content never changes.
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, path)
}
