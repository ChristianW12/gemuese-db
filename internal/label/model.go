// Package label manages label templates (Etikettenvorlagen) and the sheet
// formats (Bogenformate) they are printed on. A template only describes which
// fields are printed and how; the values come from the entry when printing.
package label

// Kind tells what a field of a template prints.
type Kind string

const (
	KindName        Kind = "name"
	KindNumber      Kind = "number"
	KindPlantType   Kind = "plant_type"
	KindAvailable   Kind = "available"
	KindDescription Kind = "description"
	KindAttribute   Kind = "attribute" // a column of the entry's type
	KindText        Kind = "text"      // fixed text, the same on every label
)

// valid reports whether k is one of the known kinds.
func (k Kind) valid() bool {
	switch k {
	case KindName, KindNumber, KindPlantType, KindAvailable, KindDescription, KindAttribute, KindText:
		return true
	}
	return false
}

// canBeMissing reports whether an entry can have no value for the kind.
// Only then the option HideIfMissing has an effect.
func (k Kind) canBeMissing() bool {
	return k == KindNumber || k == KindDescription || k == KindAttribute
}

// Align is the horizontal alignment of a field.
type Align string

const (
	AlignLeft   Align = "left"
	AlignCenter Align = "center"
	AlignRight  Align = "right"
)

// valid reports whether a is one of the known alignments.
func (a Align) valid() bool {
	return a == AlignLeft || a == AlignCenter || a == AlignRight
}

// ImagePosition tells where a label shows the cover image of the entry.
type ImagePosition string

const (
	ImageNone  ImagePosition = "none"
	ImageLeft  ImagePosition = "left"  // left of the text
	ImageRight ImagePosition = "right" // right of the text
	ImageTop   ImagePosition = "top"   // above the text
)

// ImageSettings describes the cover image and optional small additional images of a label.
type ImageSettings struct {
	Position ImagePosition `json:"position"`
	// Size is the edge length of the square image in mm. On small labels the
	// image is printed smaller, so there is always room for the text.
	Size float64 `json:"size"`
	// HideIfMissing gives the text the full width when the entry has no image;
	// otherwise the space stays free.
	HideIfMissing bool `json:"hideIfMissing"`
	// SmallCount is the maximum number of small images shown below the cover (0 = off).
	SmallCount int `json:"smallCount"`
	// SmallSize is the edge length of each square small image in mm.
	SmallSize float64 `json:"smallSize"`
}

// SheetFormatInput is the label size, margins and gaps on an A4 sheet (portrait).
// The number of labels per row and column is calculated from these measures.
// All measures are in millimeters.
type SheetFormatInput struct {
	Name         string  `json:"name"`
	LabelWidth   float64 `json:"labelWidth"`
	LabelHeight  float64 `json:"labelHeight"`
	MarginTop    float64 `json:"marginTop"`    // sheet edge to the first label
	MarginLeft   float64 `json:"marginLeft"`   // sheet edge to the first label
	MarginRight  float64 `json:"marginRight"`  // minimum free space on the right
	MarginBottom float64 `json:"marginBottom"` // minimum free space at the bottom
	GapX         float64 `json:"gapX"`
	GapY         float64 `json:"gapY"`
	CutMarks     bool    `json:"cutMarks"` // print lines for cutting plain paper
}

// SheetFormat is a stored sheet format.
type SheetFormat struct {
	ID int64 `json:"id"`
	SheetFormatInput
	TemplateCount int `json:"templateCount"` // templates using this format
}

// FieldInput is one line of a label.
type FieldInput struct {
	Kind Kind   `json:"kind"`
	Text string `json:"text"` // only for KindText
	// Linked columns, only for KindAttribute. Columns with the same name of
	// different types (e.g. "Farbe") are linked in one field.
	AttributeIDs []int64 `json:"attributeIds"`
	ShowLabel    bool    `json:"showLabel"` // print the field name in front of the value
	// HideIfMissing drops the line when the entry has no value; otherwise it
	// stays and shows "–".
	HideIfMissing bool    `json:"hideIfMissing"`
	FontSize      float64 `json:"fontSize"` // in points
	Bold          bool    `json:"bold"`
	Align         Align   `json:"align"`
	MaxLines      int     `json:"maxLines"`
}

// Field is a stored line of a label.
type Field struct {
	ID int64 `json:"id"`
	FieldInput
}

// TemplateInput is what the builder sends when saving a template.
type TemplateInput struct {
	Name          string        `json:"name"`
	SheetFormatID int64         `json:"sheetFormatId"`
	AppliesToAll  bool          `json:"appliesToAll"`
	PlantTypeIDs  []int64       `json:"plantTypeIds"` // empty when AppliesToAll is set
	Padding       float64       `json:"padding"`      // inner margin of a label in mm
	Image         ImageSettings `json:"image"`
	Fields        []FieldInput  `json:"fields"` // from top to bottom
}

// Template is a stored label template.
type Template struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	SheetFormatID int64  `json:"sheetFormatId"`
	AppliesToAll  bool   `json:"appliesToAll"`
	// Without AppliesToAll this can be empty after a type was deleted. The
	// template then applies to no type.
	PlantTypeIDs      []int64       `json:"plantTypeIds"`
	Padding           float64       `json:"padding"`
	Image             ImageSettings `json:"image"`
	Fields            []Field       `json:"fields"`
	DefaultForTypeIDs []int64       `json:"defaultForTypeIds"` // types that preselect this template
	CreatedAt         string        `json:"createdAt"`
	UpdatedAt         string        `json:"updatedAt"`
}
