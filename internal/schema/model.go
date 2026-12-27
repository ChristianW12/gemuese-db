// Package schema manages the fruit and vegetable types (Arten) and the
// attributes (Spalten) each type defines, including the options of select
// attributes.
package schema

// FieldType controls the input field, validation and filtering of an attribute.
type FieldType string

const (
	FieldText    FieldType = "text"
	FieldNumber  FieldType = "number"
	FieldDate    FieldType = "date"    // stored as YYYY-MM-DD
	FieldBoolean FieldType = "boolean" // stored as "1" or "0"
	FieldSelect  FieldType = "select"  // value is one of the attribute's options
	FieldMonths  FieldType = "months"  // stored as sorted month numbers, e.g. "2,3,4"
)

// valid reports whether t is one of the known field types.
func (t FieldType) valid() bool {
	switch t {
	case FieldText, FieldNumber, FieldDate, FieldBoolean, FieldSelect, FieldMonths:
		return true
	}
	return false
}

// Option is a selectable value of a select attribute, e.g. "festkochend".
type Option struct {
	ID          int64  `json:"id"`
	AttributeID int64  `json:"attributeId"`
	Name        string `json:"name"`
	UsageCount  int    `json:"usageCount"` // entries using this option
}

// Attribute is a column defined for a type, e.g. "Kochtyp" for "Kartoffel".
type Attribute struct {
	ID          int64     `json:"id"`
	PlantTypeID int64     `json:"plantTypeId"`
	Name        string    `json:"name"`
	FieldType   FieldType `json:"fieldType"`
	SortOrder   int       `json:"sortOrder"`
	FilledCount int       `json:"filledCount"` // entries with a value for this attribute
	Options     []Option  `json:"options"`     // only for select attributes, sorted by name
}

// PlantType is a fruit or vegetable type, e.g. "Tomate", with its attributes.
type PlantType struct {
	ID         int64       `json:"id"`
	Name       string      `json:"name"`
	EntryCount int         `json:"entryCount"` // entries of this type
	Attributes []Attribute `json:"attributes"` // sorted by SortOrder
}
