// Package image imports, stores and serves the pictures of entries.
// It works with both the database (table images) and the file system (images folder).
package image

// URLPrefix is the path under which the asset server delivers image files.
const URLPrefix = "/images/"

// Image is a single picture as sent to the frontend.
type Image struct {
	ID        int64  `json:"id"`
	URL       string `json:"url"`       // e.g. /images/3f9a....jpg, usable directly in <img src>
	IsCover   bool   `json:"isCover"`   // true for the entry's cover photo
	UpdatedAt string `json:"updatedAt"` // ISO 8601
	Filename  string `json:"-"`         // file name inside the images folder, not exposed
}

// URLFor returns the URL under which a stored file can be loaded by the frontend.
func URLFor(filename string) string {
	return URLPrefix + filename
}

// ImportResult reports which dropped files were imported and which failed.
// Errors do not abort the whole import, so one bad file does not lose the others.
type ImportResult struct {
	Images []Image  `json:"images"`
	Errors []string `json:"errors"` // German messages, one per failed file
}
