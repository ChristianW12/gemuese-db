package importer

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/csv"
	"encoding/xml"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"gemuese-db/internal/schema"
)

// utf8BOM makes Excel open a CSV file as UTF-8.
const utf8BOM = "\uFEFF"

// SaveTemplate writes an empty import file with the fixed columns to path.
// format is "xlsx" or "csv". With the id of a type, the template also gets a
// column for each of its attributes; 0 means only the fixed columns. A missing
// file extension is added. It returns the path of the written file.
func (s *Service) SaveTemplate(ctx context.Context, path, format string, typeID int64) (string, error) {
	columns, err := s.templateColumns(ctx, typeID)
	if err != nil {
		return "", err
	}
	var data []byte
	switch format {
	case "xlsx":
		data, err = xlsxTemplate(columns)
	case "csv":
		data, err = csvTemplate(columns)
	default:
		err = errors.New("Unbekanntes Format für die Vorlage")
	}
	if err != nil {
		return "", err
	}

	// The save dialog has already asked before replacing an existing file. This
	// does not cover a name that only gets its extension here.
	mode := os.O_TRUNC
	if ext := "." + format; !strings.EqualFold(filepath.Ext(path), ext) {
		path += ext
		mode = os.O_EXCL
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|mode, 0o644)
	if errors.Is(err, fs.ErrExist) {
		return "", fmt.Errorf("Die Datei „%s“ gibt es bereits", filepath.Base(path))
	}
	if err == nil {
		_, err = f.Write(data)
		err = errors.Join(err, f.Close())
	}
	if err != nil {
		return "", errors.New("Die Vorlage konnte nicht gespeichert werden. Ist die Datei noch in einem anderen Programm geöffnet?")
	}
	return path, nil
}

// templateColumn is one column of the template.
type templateColumn struct {
	header string
	// text columns are formatted as text in Excel, so it keeps leading zeros,
	// does not turn names into dates and does not read the months "2,3" as a number.
	text bool
}

// templateColumns returns the fixed columns and, for a type, its attributes in
// their order.
func (s *Service) templateColumns(ctx context.Context, typeID int64) ([]templateColumn, error) {
	columns := make([]templateColumn, 0, fixedColumns)
	for _, h := range fixedHeaders {
		columns = append(columns, templateColumn{header: h, text: true})
	}
	if typeID == 0 {
		return columns, nil
	}

	if _, err := s.schema.TypeName(ctx, typeID); err != nil {
		if errors.Is(err, schema.ErrNotFound) {
			return nil, errors.New("Die gewählte Art existiert nicht mehr. Bitte neu auswählen.")
		}
		return nil, err
	}
	attrs, err := s.schema.Attributes(ctx, typeID)
	if err != nil {
		return nil, err
	}
	for _, a := range attrs {
		text := a.FieldType == schema.FieldText || a.FieldType == schema.FieldSelect || a.FieldType == schema.FieldMonths
		columns = append(columns, templateColumn{header: a.Name, text: text})
	}
	return columns, nil
}

// csvTemplate uses semicolons, because German Excel expects them.
func csvTemplate(columns []templateColumn) ([]byte, error) {
	headers := make([]string, len(columns))
	for i, c := range columns {
		headers[i] = c.header
	}
	var buf bytes.Buffer
	buf.WriteString(utf8BOM)
	w := csv.NewWriter(&buf)
	w.Comma = ';'
	w.UseCRLF = true
	if err := w.Write(headers); err != nil {
		return nil, err
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

// xlsxTemplate builds a minimal workbook with a header row.
func xlsxTemplate(columns []templateColumn) ([]byte, error) {
	var cols, cells strings.Builder
	for i, c := range columns {
		style := 0
		if c.text {
			style = 1
		}
		fmt.Fprintf(&cols, `<col min="%d" max="%d" width="24" style="%d" customWidth="1"/>`, i+1, i+1, style)
		fmt.Fprintf(&cells, `<c r="%s1" s="2" t="inlineStr"><is><t>`, columnLetters(i))
		if err := xml.EscapeText(&cells, []byte(c.header)); err != nil {
			return nil, err
		}
		cells.WriteString(`</t></is></c>`)
	}

	const head = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n"
	const mainNS = `xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`
	const docRels = `http://schemas.openxmlformats.org/officeDocument/2006/relationships`
	const sheetML = `application/vnd.openxmlformats-officedocument.spreadsheetml.`

	parts := []struct{ name, body string }{
		{"[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
			`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
			`<Default Extension="xml" ContentType="application/xml"/>` +
			`<Override PartName="/xl/workbook.xml" ContentType="` + sheetML + `sheet.main+xml"/>` +
			`<Override PartName="/xl/worksheets/sheet1.xml" ContentType="` + sheetML + `worksheet+xml"/>` +
			`<Override PartName="/xl/styles.xml" ContentType="` + sheetML + `styles+xml"/>` +
			`</Types>`},
		{"_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
			`<Relationship Id="rId1" Type="` + docRels + `/officeDocument" Target="xl/workbook.xml"/>` +
			`</Relationships>`},
		{"xl/workbook.xml", `<workbook ` + mainNS + ` xmlns:r="` + docRels + `">` +
			`<sheets><sheet name="Import" sheetId="1" r:id="rId1"/></sheets></workbook>`},
		{"xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
			`<Relationship Id="rId1" Type="` + docRels + `/worksheet" Target="worksheets/sheet1.xml"/>` +
			`<Relationship Id="rId2" Type="` + docRels + `/styles" Target="styles.xml"/>` +
			`</Relationships>`},
		// Cell styles: 0 = default, 1 = text, 2 = bold text for the header.
		{"xl/styles.xml", `<styleSheet ` + mainNS + `>` +
			`<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
			`<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
			`<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
			`<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
			`<cellXfs count="3">` +
			`<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
			`<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
			`<xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>` +
			`</cellXfs></styleSheet>`},
		// The header row stays visible while scrolling.
		{"xl/worksheets/sheet1.xml", `<worksheet ` + mainNS + `>` +
			`<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
			`<cols>` + cols.String() + `</cols>` +
			`<sheetData><row r="1">` + cells.String() + `</row></sheetData></worksheet>`},
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, p := range parts {
		w, err := zw.Create(p.name)
		if err != nil {
			return nil, err
		}
		if _, err := w.Write([]byte(head + p.body)); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
