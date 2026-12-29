// Package importer reads CSV and Excel files and writes entries, attributes and their
// values into the database, with a preview step before anything is changed.
package importer

import "gemuese-db/internal/schema"

// Column describes one CSV column for the mapping step in the frontend.
type Column struct {
	Index    int      `json:"index"`
	Header   string   `json:"header"`
	Samples  []string `json:"samples"`
	Detected string   `json:"detected"` // text, number, date, boolean or empty
}

// Analysis is what the frontend shows after reading a file. Columns contains
// only the columns after the fixed ones.
type Analysis struct {
	Columns  []Column `json:"columns"`
	RowCount int      `json:"rowCount"`
}

// AttributeColumn maps one column to an attribute with a field type.
type AttributeColumn struct {
	Column    int    `json:"column"`
	FieldType string `json:"fieldType"`
}

// Mapping tells the importer what the columns after the fixed ones (type, name,
// number and description) contain. Column indices are 0-based; -1 means the
// column is not present.
type Mapping struct {
	AvailableColumn int               `json:"availableColumn"`
	Attributes      []AttributeColumn `json:"attributes"`
}

// NewType is a plant type that will be created by the import.
type NewType struct {
	Name string `json:"name"`
}

// NewAttribute is an attribute that will be created for a plant type.
type NewAttribute struct {
	Type      string `json:"type"`
	Name      string `json:"name"`
	FieldType string `json:"fieldType"`
}

// RowPlan describes what will happen to one CSV row.
type RowPlan struct {
	Row      int    `json:"row"`
	Name     string `json:"name"`
	Number   string `json:"number"`
	TypeName string `json:"typeName"`
	Action   string `json:"action"` // "new" or "update"
	Filled   int    `json:"filled"`
	EntryID  int64  `json:"entryId"`
}

// Issue reports a problem with one row, shown in the preview.
type Issue struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

// Preview is the dry-run result shown before the import is applied.
type Preview struct {
	NewTypes       []NewType      `json:"newTypes"`
	NewAttributes  []NewAttribute `json:"newAttributes"`
	Rows           []RowPlan      `json:"rows"`
	NewEntries     int            `json:"newEntries"`
	UpdatedEntries int            `json:"updatedEntries"`
	Issues         []Issue        `json:"issues"`
}

// Result is the summary after the import was applied.
type Result struct {
	NewTypes       int     `json:"newTypes"`
	NewAttributes  int     `json:"newAttributes"`
	NewEntries     int     `json:"newEntries"`
	UpdatedEntries int     `json:"updatedEntries"`
	Skipped        int     `json:"skipped"`
	BackupPath     string  `json:"backupPath"`
	Errors         []Issue `json:"errors"`
}

// --- Internal plan (not serialized) ---

// attrColumn is a validated attribute column of the file.
type attrColumn struct {
	index     int
	name      string
	fieldType schema.FieldType
}

// newAttr is an attribute that will be created for a plant type.
type newAttr struct {
	typeName  string
	name      string
	fieldType schema.FieldType
}

// plannedValue is one attribute value to store for a row. For select attributes
// only optionID is set, otherwise only value.
type plannedValue struct {
	attributeName string
	value         string
	optionID      *int64
}

// plannedRow is one CSV row after resolution and validation.
type plannedRow struct {
	row         int
	action      string // "new" or "update"
	name        string
	number      string
	description string
	setTexts    bool // update only: number or description differ from the stored ones
	typeName    string
	available   bool
	entryID     int64
	values      []plannedValue
}

// plan is the resolved result of buildPlan, ready to be previewed or executed.
type plan struct {
	types    []schema.PlantType
	newTypes []string
	newAttrs []newAttr
	rows     []plannedRow
	issues   []Issue
}
