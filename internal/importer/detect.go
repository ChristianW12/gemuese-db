package importer

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"gemuese-db/internal/schema"
)

// detectDelimiter picks the delimiter that splits the header into the most columns.
func detectDelimiter(data []byte) rune {
	best, bestCols := rune(','), 1
	for _, d := range []rune{';', ',', '\t'} {
		r := csv.NewReader(bytes.NewReader(data))
		r.Comma = d
		r.FieldsPerRecord = -1
		if rec, err := r.Read(); err == nil && len(rec) > bestCols {
			best, bestCols = d, len(rec)
		}
	}
	return best
}

// cell returns the value in the given column, or "" when the row is shorter.
func cell(row []string, col int) string {
	if col < 0 || col >= len(row) {
		return ""
	}
	return row[col]
}

// samples returns up to n non-empty, trimmed values.
func samples(values []string, n int) []string {
	out := []string{}
	for _, v := range values {
		if s := strings.TrimSpace(v); s != "" {
			out = append(out, s)
			if len(out) == n {
				break
			}
		}
	}
	return out
}

// detectType decides the field type from the non-empty values of one column.
func detectType(values []string) string {
	vals := nonEmpty(values)
	if len(vals) == 0 {
		return "empty"
	}
	if allBoolWords(vals) {
		return "boolean"
	}
	if allDates(vals) {
		return "date"
	}
	if allNumbers(vals) {
		return "number"
	}
	return "text"
}

func nonEmpty(values []string) []string {
	out := []string{}
	for _, v := range values {
		if s := strings.TrimSpace(v); s != "" {
			out = append(out, s)
		}
	}
	return out
}

// boolWords are the words recognised as Ja/Nein. "1"/"0" are deliberately not
// listed, so a column of just numbers is not mistaken for a boolean column.
var boolWords = map[string]bool{
	"ja": true, "nein": true, "yes": true, "no": true,
	"true": true, "false": true, "wahr": true, "falsch": true,
}

func allBoolWords(vals []string) bool {
	for _, v := range vals {
		if !boolWords[strings.ToLower(v)] {
			return false
		}
	}
	return true
}

func allNumbers(vals []string) bool {
	for _, v := range vals {
		f, err := strconv.ParseFloat(strings.ReplaceAll(v, ",", "."), 64)
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return false
		}
	}
	return true
}

func allDates(vals []string) bool {
	for _, v := range vals {
		if _, ok := parseDate(v); !ok {
			return false
		}
	}
	return true
}

// parseDate accepts YYYY-MM-DD and DD.MM.YYYY and returns the value as YYYY-MM-DD.
func parseDate(s string) (string, bool) {
	s = strings.TrimSpace(s)
	if _, err := time.Parse(time.DateOnly, s); err == nil {
		return s, true
	}
	parts := strings.Split(s, ".")
	if len(parts) != 3 || len(parts[2]) != 4 {
		return "", false
	}
	day, err1 := strconv.Atoi(parts[0])
	month, err2 := strconv.Atoi(parts[1])
	year, err3 := strconv.Atoi(parts[2])
	if err1 != nil || err2 != nil || err3 != nil {
		return "", false
	}
	d := time.Date(year, time.Month(month), day, 0, 0, 0, 0, time.UTC)
	if d.Year() != year || int(d.Month()) != month || d.Day() != day {
		return "", false // rejects impossible dates like 31.02.2026
	}
	return d.Format(time.DateOnly), true
}

// normalizeCell converts a raw CSV value into the storage form of the field
// type. It handles the user-facing formats of boolean and date; number, text
// and months are validated later by entry.CleanValue.
func normalizeCell(raw string, ft schema.FieldType) (string, error) {
	raw = strings.TrimSpace(raw)
	switch ft {
	case schema.FieldBoolean:
		switch strings.ToLower(raw) {
		case "1", "ja", "yes", "true", "wahr":
			return "1", nil
		case "0", "nein", "no", "false", "falsch":
			return "0", nil
		default:
			return "", fmt.Errorf("„%s“ ist kein Ja/Nein-Wert", raw)
		}
	case schema.FieldDate:
		d, ok := parseDate(raw)
		if !ok {
			return "", fmt.Errorf("„%s“ ist kein gültiges Datum", raw)
		}
		return d, nil
	default:
		return raw, nil
	}
}

// parseAvailable converts a cell of the "Verfügbar" column into a boolean.
func parseAvailable(raw string) (bool, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "1", "ja", "yes", "true", "wahr":
		return true, nil
	case "0", "nein", "no", "false", "falsch":
		return false, nil
	}
	return false, fmt.Errorf("„%s“ ist kein gültiger Verfügbarkeits-Wert", raw)
}

// fold normalizes a name for case-insensitive lookups and deduplication.
func fold(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}

// knownFieldType reports whether ft is one of the field types the import supports.
func knownFieldType(ft schema.FieldType) bool {
	switch ft {
	case schema.FieldText, schema.FieldNumber, schema.FieldDate, schema.FieldBoolean, schema.FieldSelect, schema.FieldMonths:
		return true
	}
	return false
}
