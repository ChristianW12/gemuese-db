package importer

import (
	"archive/zip"
	"encoding/xml"
	"errors"
	"path"
	"strconv"
	"strings"
	"time"
)

// maxColumns is the column limit of Excel. Larger references are invalid.
const maxColumns = 16384

// --- Minimal OpenXML structures, only what is needed to read cell values ---

type xlsxWorkbook struct {
	Props struct {
		Date1904 string `xml:"date1904,attr"`
	} `xml:"workbookPr"`
	Sheets []struct {
		Attrs []xml.Attr `xml:",any,attr"`
	} `xml:"sheets>sheet"`
}

type xlsxRels struct {
	Items []struct {
		ID     string `xml:"Id,attr"`
		Target string `xml:"Target,attr"`
	} `xml:"Relationship"`
}

type xlsxStyles struct {
	Formats []struct {
		ID   int    `xml:"numFmtId,attr"`
		Code string `xml:"formatCode,attr"`
	} `xml:"numFmts>numFmt"`
	CellFormats []struct {
		FormatID int `xml:"numFmtId,attr"`
	} `xml:"cellXfs>xf"`
}

// xlsxText is a shared or inline string, either plain or split into formatted runs.
type xlsxText struct {
	Text string `xml:"t"`
	Runs []struct {
		Text string `xml:"t"`
	} `xml:"r"`
}

func (t xlsxText) String() string {
	s := t.Text
	for _, r := range t.Runs {
		s += r.Text
	}
	return s
}

type xlsxSheet struct {
	Rows []struct {
		Num   int        `xml:"r,attr"`
		Cells []xlsxCell `xml:"c"`
	} `xml:"sheetData>row"`
}

type xlsxCell struct {
	Ref    string   `xml:"r,attr"`
	Type   string   `xml:"t,attr"`
	Style  int      `xml:"s,attr"`
	Value  string   `xml:"v"`
	Inline xlsxText `xml:"is"`
}

// xlsxReader holds the workbook-wide data needed to turn cells into text.
type xlsxReader struct {
	files     map[string]*zip.File
	strings   []xlsxText
	dateStyle []bool // per cell style: is the number a date?
	date1904  bool
}

// readXLSX reads all rows of the first worksheet of an Excel file.
func readXLSX(file string) ([]tableRow, error) {
	zr, err := zip.OpenReader(file)
	if err != nil {
		return nil, errors.New("Die Datei konnte nicht als Excel-Datei gelesen werden")
	}
	defer zr.Close()

	x := &xlsxReader{files: map[string]*zip.File{}}
	for _, f := range zr.File {
		x.files[strings.TrimPrefix(f.Name, "/")] = f
	}
	rows, err := x.read()
	if err != nil {
		return nil, errors.New("Die Datei ist keine gültige Excel-Datei")
	}
	return rows, nil
}

func (x *xlsxReader) read() ([]tableRow, error) {
	sheetPath, err := x.openWorkbook()
	if err != nil {
		return nil, err
	}
	var sheet xlsxSheet
	if err := x.decode(sheetPath, &sheet); err != nil {
		return nil, err
	}

	rows := make([]tableRow, 0, len(sheet.Rows))
	lastNum := 0
	for _, r := range sheet.Rows {
		// Row and cell references are optional; without them the position counts.
		num := r.Num
		if num == 0 {
			num = lastNum + 1
		}
		lastNum = num

		row := tableRow{num: num}
		next := 0
		for _, c := range r.Cells {
			col := next
			if c.Ref != "" {
				if col = columnIndex(c.Ref); col < 0 {
					return nil, errors.New("invalid cell reference")
				}
			}
			next = col + 1
			// Formatted but empty cells are common and must not widen the table.
			value := x.cellText(c)
			if strings.TrimSpace(value) == "" {
				continue
			}
			for len(row.cells) <= col {
				row.cells = append(row.cells, "")
			}
			row.cells[col] = value
		}
		rows = append(rows, row)
	}
	return rows, nil
}

// openWorkbook loads shared strings and styles and returns the path of the first sheet.
func (x *xlsxReader) openWorkbook() (string, error) {
	var wb xlsxWorkbook
	var rels xlsxRels
	if err := x.decode("xl/workbook.xml", &wb); err != nil {
		return "", err
	}
	if err := x.decode("xl/_rels/workbook.xml.rels", &rels); err != nil {
		return "", err
	}
	x.date1904 = wb.Props.Date1904 == "1" || wb.Props.Date1904 == "true"

	// Both parts are optional in the format.
	if _, ok := x.files["xl/sharedStrings.xml"]; ok {
		var sst struct {
			Items []xlsxText `xml:"si"`
		}
		if err := x.decode("xl/sharedStrings.xml", &sst); err != nil {
			return "", err
		}
		x.strings = sst.Items
	}
	if _, ok := x.files["xl/styles.xml"]; ok {
		var styles xlsxStyles
		if err := x.decode("xl/styles.xml", &styles); err != nil {
			return "", err
		}
		x.dateStyle = dateStyles(styles)
	}

	if len(wb.Sheets) == 0 {
		return "", errors.New("workbook without sheets")
	}
	for _, a := range wb.Sheets[0].Attrs {
		if a.Name.Local != "id" {
			continue
		}
		for _, rel := range rels.Items {
			if rel.ID != a.Value {
				continue
			}
			if strings.HasPrefix(rel.Target, "/") {
				return strings.TrimPrefix(path.Clean(rel.Target), "/"), nil
			}
			return path.Join("xl", rel.Target), nil
		}
	}
	return "", errors.New("first sheet not found")
}

func (x *xlsxReader) decode(name string, dst any) error {
	f, ok := x.files[name]
	if !ok {
		return errors.New("missing part " + name)
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	return xml.NewDecoder(rc).Decode(dst)
}

// cellText returns the value of a cell in the form a user would type it.
func (x *xlsxReader) cellText(c xlsxCell) string {
	switch c.Type {
	case "s":
		i, err := strconv.Atoi(strings.TrimSpace(c.Value))
		if err != nil || i < 0 || i >= len(x.strings) {
			return ""
		}
		return x.strings[i].String()
	case "inlineStr":
		return c.Inline.String()
	case "b":
		if c.Value == "1" {
			return "wahr"
		}
		return "falsch"
	case "d": // ISO 8601 date, optionally with a time
		day, _, _ := strings.Cut(c.Value, "T")
		return day
	case "", "n":
		f, err := strconv.ParseFloat(c.Value, 64)
		if err != nil {
			return c.Value
		}
		if c.Style >= 0 && c.Style < len(x.dateStyle) && x.dateStyle[c.Style] {
			if d, ok := serialDate(f, x.date1904); ok {
				return d
			}
		}
		// Excel shows 15 significant digits; the file may contain rounding noise.
		if r, err := strconv.ParseFloat(strconv.FormatFloat(f, 'g', 15, 64), 64); err == nil {
			f = r
		}
		return strconv.FormatFloat(f, 'f', -1, 64)
	}
	return c.Value // formula text and error values
}

// serialDate converts Excel's day number into DD.MM.YYYY.
func serialDate(serial float64, date1904 bool) (string, bool) {
	if serial < 1 || serial > 2958465 { // 31.12.9999
		return "", false
	}
	days := int(serial)
	base := time.Date(1899, 12, 30, 0, 0, 0, 0, time.UTC)
	if date1904 {
		base = time.Date(1904, 1, 1, 0, 0, 0, 0, time.UTC)
	} else if days < 60 {
		days++ // Excel counts a 29.02.1900 that never existed
	}
	return base.AddDate(0, 0, days).Format("02.01.2006"), true
}

// dateStyles reports for every cell style whether it displays a date.
func dateStyles(s xlsxStyles) []bool {
	codes := make(map[int]string, len(s.Formats))
	for _, f := range s.Formats {
		codes[f.ID] = f.Code
	}
	out := make([]bool, len(s.CellFormats))
	for i, cf := range s.CellFormats {
		if code, ok := codes[cf.FormatID]; ok {
			out[i] = isDateCode(code)
		} else {
			// Built-in date formats are not listed in the file.
			out[i] = cf.FormatID >= 14 && cf.FormatID <= 17 || cf.FormatID == 22
		}
	}
	return out
}

// isDateCode reports whether a number format contains a day or a year. Quoted
// text, escaped characters and [..] sections such as colors do not count.
func isDateCode(code string) bool {
	inQuote, inBracket, skip := false, false, false
	for _, r := range code {
		switch {
		case skip:
			skip = false
		case inQuote:
			inQuote = r != '"'
		case inBracket:
			inBracket = r != ']'
		case r == '\\' || r == '_' || r == '*':
			skip = true
		case r == '"':
			inQuote = true
		case r == '[':
			inBracket = true
		case strings.ContainsRune("dDyY", r):
			return true
		}
	}
	return false
}

// columnIndex returns the 0-based column of a cell reference such as "D2", or -1.
func columnIndex(ref string) int {
	n := 0
	for _, r := range ref {
		if r < 'A' || r > 'Z' {
			break
		}
		n = n*26 + int(r-'A') + 1
		if n > maxColumns {
			return -1
		}
	}
	return n - 1
}
