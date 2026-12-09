// Package entry manages the fruit and vegetable entries.
package entry

import (
	"gemuese-db/internal/catalog"
	"gemuese-db/internal/image"
)

// Entry is a complete entry including all images, used by the detail view and the form.
type Entry struct {
	ID          int64         `json:"id"`
	Name        string        `json:"name"`
	Description string        `json:"description"`
	Variety     *catalog.Item `json:"variety"` // nil when not set
	Genus       *catalog.Item `json:"genus"`
	Color       *catalog.Item `json:"color"`
	Images      []image.Image `json:"images"` // cover first
	CreatedAt   string        `json:"createdAt"`
	UpdatedAt   string        `json:"updatedAt"`
}

// Summary is the short form of an entry used by lists and tables.
type Summary struct {
	ID         int64         `json:"id"`
	Name       string        `json:"name"`
	Variety    *catalog.Item `json:"variety"`
	Genus      *catalog.Item `json:"genus"`
	Color      *catalog.Item `json:"color"`
	CoverURL   string        `json:"coverUrl"` // empty when the entry has no images
	ImageCount int           `json:"imageCount"`
	UpdatedAt  string        `json:"updatedAt"`
}

// Input is what the form sends when creating or updating an entry.
type Input struct {
	Name         string  `json:"name"`
	Description  string  `json:"description"`
	VarietyID    *int64  `json:"varietyId"` // nil = not set
	GenusID      *int64  `json:"genusId"`
	ColorID      *int64  `json:"colorId"`
	ImageIDs     []int64 `json:"imageIds"`     // all images the entry should have afterwards
	CoverImageID *int64  `json:"coverImageId"` // must be one of ImageIDs; nil = first image
}
