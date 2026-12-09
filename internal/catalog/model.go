// Package catalog manages the lookup values varieties (Sorten),
// genera (Gattungen) and colors (Farben).
package catalog

// Kind selects one of the three lookup tables.
type Kind string

const (
	KindVariety Kind = "variety" // Sorte
	KindGenus   Kind = "genus"   // Gattung
	KindColor   Kind = "color"   // Farbe
)

// Item is a single lookup value, e.g. the color "Rot".
type Item struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Catalog contains all lookup values at once, so the frontend can load
// everything it needs for a form with a single call.
type Catalog struct {
	Varieties []Item `json:"varieties"`
	Genera    []Item `json:"genera"`
	Colors    []Item `json:"colors"`
}
