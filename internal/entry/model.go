// Package entry manages the fruit and vegetable entries.
package entry

import (
	"gemuese-db/internal/image"
	"gemuese-db/internal/schema"
)

// PlantTypeRef names the type of an entry.
type PlantTypeRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// AttributeValue is one attribute of an entry together with its value.
// Value is the stored text for text, number (e.g. "12.5"), date (YYYY-MM-DD),
// boolean ("1"/"0") and months (e.g. "2,3,4"); for select attributes it is the option name and
// OptionID is set. An empty Value means the field is not filled.
type AttributeValue struct {
	AttributeID int64            `json:"attributeId"`
	Name        string           `json:"name"`
	FieldType   schema.FieldType `json:"fieldType"`
	Value       string           `json:"value"`
	OptionID    *int64           `json:"optionId"`
}

// Entry is a complete entry including all images, used by the detail view and the form.
type Entry struct {
	ID          int64        `json:"id"`
	Name        string       `json:"name"`
	Number      string       `json:"number"` // optional user-chosen identifier
	Description string       `json:"description"`
	PlantType   PlantTypeRef `json:"plantType"`
	Available   bool         `json:"available"` // whether the entry is currently available
	// All attributes of the type in sort order, also the empty ones.
	Attributes []AttributeValue `json:"attributes"`
	Images     []image.Image    `json:"images"` // cover first
	CreatedAt  string           `json:"createdAt"`
	UpdatedAt  string           `json:"updatedAt"`
}

// Summary is the short form of an entry used by the card overview and filters.
type Summary struct {
	ID        int64        `json:"id"`
	Name      string       `json:"name"`
	Number    string       `json:"number"` // optional user-chosen identifier, used by search
	PlantType PlantTypeRef `json:"plantType"`
	Available bool         `json:"available"`
	// Only the filled attributes, in sort order.
	Attributes []AttributeValue `json:"attributes"`
	CoverURL   string           `json:"coverUrl"` // empty when the entry has no images
	ImageCount int              `json:"imageCount"`
	UpdatedAt  string           `json:"updatedAt"`
}

// Row is one entry in the table view: all fields except the images.
type Row struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Number      string `json:"number"`
	Description string `json:"description"`
	Available   bool   `json:"available"`
	// Only the filled attributes, in sort order.
	Attributes []AttributeValue `json:"attributes"`
}

// RowInput is a changed row of the table view. It has no type and no images,
// because the table cannot change them.
type RowInput struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Number      string `json:"number"`
	Description string `json:"description"`
	Available   bool   `json:"available"`
	// All attributes; missing ones are cleared. Select attributes may send the
	// name of the option in Value instead of OptionID. New names are created.
	Values []ValueInput `json:"values"`
}

// ValueInput is the value of one attribute sent by the form.
// Select attributes send OptionID, all others send Value. Empty means "not filled".
type ValueInput struct {
	AttributeID int64  `json:"attributeId"`
	Value       string `json:"value"`
	OptionID    *int64 `json:"optionId"`
}

// Input is what the form sends when creating or updating an entry.
type Input struct {
	Name         string       `json:"name"`
	Number       string       `json:"number"`
	Description  string       `json:"description"`
	PlantTypeID  int64        `json:"plantTypeId"` // required
	Available    bool         `json:"available"`
	Values       []ValueInput `json:"values"`
	ImageIDs     []int64      `json:"imageIds"`     // all images the entry should have afterwards
	CoverImageID *int64       `json:"coverImageId"` // must be one of ImageIDs; nil = first image
}
