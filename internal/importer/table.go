package importer

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

// Every import file starts with the same four columns, the fields every entry
// has. All further columns are optional and hold the attributes of the types.
const (
	typeColumn        = 0
	nameColumn        = 1
	numberColumn      = 2
	descriptionColumn = 3
	fixedColumns      = 4
)

// fixedHeaders are the headers of the fixed columns, in file order.
var fixedHeaders = [fixedColumns]string{"Art", "Name", "Nummer", "Beschreibung"}

// tableRow is one row of an import file. num is the 1-based row number shown to
// the user, which matches the row number in a spreadsheet program.
type tableRow struct {
	num   int
	cells []string
}

// table is the validated content of an import file.
type table struct {
	header []string
	rows   []tableRow // data rows, without the header and without blank rows
}

// readTable reads a CSV or Excel file and checks that it follows the template.
func readTable(path string) (table, error) {
	var rows []tableRow
	var err error
	switch strings.ToLower(filepath.Ext(path)) {
	case ".csv":
		rows, err = readCSV(path)
	case ".xlsx":
		rows, err = readXLSX(path)
	default:
		return table{}, errors.New("Bitte eine Excel-Datei (.xlsx) oder eine CSV-Datei (.csv) wählen")
	}
	if err != nil {
		return table{}, err
	}
	return newTable(rows)
}

// newTable splits the rows into header and data and validates the header.
func newTable(all []tableRow) (table, error) {
	rows := make([]tableRow, 0, len(all))
	width := 0
	for _, r := range all {
		if !isBlank(r.cells) {
			rows = append(rows, r)
			width = max(width, len(r.cells))
		}
	}
	if len(rows) == 0 {
		return table{}, errors.New("Die Datei ist leer")
	}

	// Pad the header, so every column that has values also has a header cell.
	header := make([]string, width)
	for i, h := range rows[0].cells {
		header[i] = strings.TrimSpace(h)
	}
	t := table{header: header, rows: rows[1:]}

	for i, want := range fixedHeaders {
		if i >= len(header) || fold(header[i]) != fold(want) {
			return table{}, errors.New("Die ersten vier Spalten müssen „Art“, „Name“, „Nummer“ und „Beschreibung“ heißen, in dieser Reihenfolge. Bitte die Vorlage verwenden.")
		}
	}
	for i := fixedColumns; i < len(header); i++ {
		if header[i] == "" && len(nonEmpty(t.column(i))) > 0 {
			return table{}, fmt.Errorf("Spalte %s enthält Werte, hat aber keine Überschrift", columnLetters(i))
		}
	}
	return t, nil
}

// column returns the raw values of one column for all data rows.
func (t table) column(i int) []string {
	values := make([]string, len(t.rows))
	for r, row := range t.rows {
		values[r] = cell(row.cells, i)
	}
	return values
}

func isBlank(cells []string) bool {
	return len(nonEmpty(cells)) == 0
}

// readCSV reads all rows of a CSV file and detects its delimiter and encoding.
func readCSV(path string) ([]tableRow, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, errors.New("Die Datei konnte nicht gelesen werden")
	}
	data = toUTF8(data)

	r := csv.NewReader(bytes.NewReader(data))
	r.Comma = detectDelimiter(data)
	r.FieldsPerRecord = -1
	records, err := r.ReadAll()
	if err != nil {
		return nil, errors.New("Die Datei ist keine gültige CSV-Datei")
	}
	rows := make([]tableRow, len(records))
	for i, rec := range records {
		rows[i] = tableRow{num: i + 1, cells: rec}
	}
	return rows, nil
}

// windows1252 maps the bytes 0x80 to 0x9F, the only ones that differ from Latin-1.
var windows1252 = [32]rune{
	'€', 0x81, '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', 0x8D, 'Ž', 0x8F,
	0x90, '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', 0x9D, 'ž', 'Ÿ',
}

// toUTF8 removes the byte order mark and converts files that are not valid
// UTF-8. Excel on Windows saves plain "CSV" files as Windows-1252, which would
// otherwise break umlauts.
func toUTF8(data []byte) []byte {
	data = bytes.TrimPrefix(data, []byte(utf8BOM))
	if utf8.Valid(data) {
		return data
	}
	var b bytes.Buffer
	b.Grow(len(data) + len(data)/8)
	for _, c := range data {
		if c >= 0x80 && c <= 0x9F {
			b.WriteRune(windows1252[c-0x80])
		} else {
			b.WriteRune(rune(c))
		}
	}
	return b.Bytes()
}

// columnLetters turns a 0-based column index into its spreadsheet name, e.g. 3 into "D".
func columnLetters(i int) string {
	s := ""
	for ; i >= 0; i = i/26 - 1 {
		s = string(rune('A'+i%26)) + s
	}
	return s
}
