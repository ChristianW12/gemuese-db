package importer

import (
	"archive/zip"
	"context"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/schema"
)

// writeFile stores content in a temp file and returns its path.
func writeFile(t *testing.T, name, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestReadTableHeader(t *testing.T) {
	cases := []struct {
		name, content, wantErr string
	}{
		{"exact", "Art;Name;Nummer;Beschreibung\n", ""},
		{"case and spaces", " art ;NAME;nummer; beschreibung;Farbe\n", ""},
		{"byte order mark", utf8BOM + "Art;Name;Nummer;Beschreibung\n", ""},
		{"comma", "Art,Name,Nummer,Beschreibung\n", ""},
		{"wrong order", "Name;Art;Nummer;Beschreibung\n", "Die ersten vier Spalten"},
		{"missing description", "Art;Name;Nummer;Farbe\n", "Die ersten vier Spalten"},
		{"too few columns", "Art;Name;Nummer\n", "Die ersten vier Spalten"},
		{"empty file", "", "Die Datei ist leer"},
		{"values without header", "Art;Name;Nummer;Beschreibung;;Farbe\nTomate;A;1;;x;Rot\n", "Spalte E"},
		{"values beyond header", "Art;Name;Nummer;Beschreibung\nTomate;A;1;;;x\n", "Spalte F"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := readTable(writeFile(t, "import.csv", c.content))
			if c.wantErr == "" && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if c.wantErr != "" && (err == nil || !strings.Contains(err.Error(), c.wantErr)) {
				t.Fatalf("error = %v, want %q", err, c.wantErr)
			}
		})
	}

	if _, err := readTable(writeFile(t, "import.xls", "x")); err == nil {
		t.Error("expected an error for an unsupported file type")
	}
	if _, err := readTable(writeFile(t, "import.xlsx", "not a zip")); err == nil {
		t.Error("expected an error for a broken Excel file")
	}
}

func TestReadCSVWindows1252(t *testing.T) {
	// "Gemüse €" the way Excel on Windows saves a plain CSV file.
	tab, err := readTable(writeFile(t, "import.csv", "Art;Name;Nummer;Beschreibung\nGem\xfcse \x80;A;;\n"))
	if err != nil {
		t.Fatal(err)
	}
	if got := tab.rows[0].cells[typeColumn]; got != "Gemüse €" {
		t.Errorf("type = %q, want Gemüse €", got)
	}
}

func TestReadXLSX(t *testing.T) {
	path := filepath.Join(t.TempDir(), "import.xlsx")
	writeXLSX(t, path, map[string]string{
		"xl/workbook.xml": `<workbook xmlns:r="r"><sheets><sheet name="A" sheetId="1" r:id="rId7"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": `<Relationships>
			<Relationship Id="rId7" Target="worksheets/data.xml"/></Relationships>`,
		"xl/sharedStrings.xml": `<sst><si><t>Art</t></si><si><t>Name</t></si><si><t>Nummer</t></si><si><t>Beschreibung</t></si>
			<si><t>Aussaat</t></si><si><t>Ertrag</t></si><si><t>Bio</t></si><si><r><t>To</t></r><r><t>mate</t></r></si></sst>`,
		// Style 1 is a built-in date, style 2 a custom date, style 3 a number with a unit.
		"xl/styles.xml": `<styleSheet><numFmts>
			<numFmt numFmtId="164" formatCode="[$-407]d/\ mmmm\ yyyy"/><numFmt numFmtId="165" formatCode="0.0&quot; dag&quot;"/></numFmts>
			<cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>`,
		"xl/worksheets/data.xml": `<worksheet><sheetData>
			<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
				<c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c><c r="G1" t="s"><v>6</v></c><c r="Z1" s="1"/></row>
			<row r="2"><c r="A2" t="s"><v>7</v></c><c r="B2" t="inlineStr"><is><t>Eins</t></is></c><c r="C2" t="s"><v>99</v></c>
				<c r="E2" s="1"><v>46093</v></c><c r="F2" s="3"><v>0.30000000000000004</v></c><c r="G2" t="b"><v>1</v></c></row>
			<row r="5"><c r="A5" t="s"><v>7</v></c><c r="B5" t="str"><v>Zwei</v></c>
				<c r="D5" t="inlineStr"><is><t>Robust</t></is></c><c r="E5" s="2"><v>46094.5</v></c><c r="G5" t="b"><v>0</v></c></row>
		</sheetData></worksheet>`,
	})

	tab, err := readTable(path)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"Art", "Name", "Nummer", "Beschreibung", "Aussaat", "Ertrag", "Bio"}; !reflect.DeepEqual(tab.header, want) {
		t.Errorf("header = %q, want %q", tab.header, want)
	}
	want := []tableRow{
		{num: 2, cells: []string{"Tomate", "Eins", "", "", "12.03.2026", "0.3", "wahr"}},
		{num: 5, cells: []string{"Tomate", "Zwei", "", "Robust", "13.03.2026", "", "falsch"}},
	}
	if !reflect.DeepEqual(tab.rows, want) {
		t.Errorf("rows = %+v, want %+v", tab.rows, want)
	}
}

func writeXLSX(t *testing.T, path string, parts map[string]string) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	zw := zip.NewWriter(f)
	for name, body := range parts {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestSaveTemplate(t *testing.T) {
	ctx := context.Background()
	svc := &Service{}
	for _, format := range []string{"xlsx", "csv"} {
		// The extension is added when the user leaves it out.
		base := filepath.Join(t.TempDir(), "vorlage")
		path, err := svc.SaveTemplate(ctx, base, format, 0)
		if err != nil {
			t.Fatal(err)
		}
		if path != base+"."+format {
			t.Errorf("path = %q, want extension .%s", path, format)
		}

		// The importer must accept its own template.
		tab, err := readTable(path)
		if err != nil {
			t.Fatalf("%s template is not readable: %v", format, err)
		}
		if !reflect.DeepEqual(tab.header, fixedHeaders[:]) || len(tab.rows) != 0 {
			t.Errorf("%s template = %+v", format, tab)
		}

		// Without the extension the dialog could not ask before replacing the
		// file, with the extension it did.
		if _, err := svc.SaveTemplate(ctx, base, format, 0); err == nil {
			t.Errorf("%s: expected an error instead of replacing the file", format)
		}
		if _, err := svc.SaveTemplate(ctx, path, format, 0); err != nil {
			t.Errorf("%s: confirmed replace failed: %v", format, err)
		}
	}
	if _, err := svc.SaveTemplate(ctx, "x", "pdf", 0); err == nil {
		t.Error("expected an error for an unknown format")
	}
}

func TestSaveTemplateForType(t *testing.T) {
	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	sRepo := schema.NewRepository(db)
	svc := NewService(db, "", sRepo, entry.NewRepository(db))

	tomato, err := sRepo.CreateType(ctx, "Tomate")
	if err != nil {
		t.Fatal(err)
	}
	other, err := sRepo.CreateType(ctx, "Kartoffel")
	if err != nil {
		t.Fatal(err)
	}
	// The names contain characters with a meaning in XML and CSV.
	attrs := []struct {
		typeID    int64
		name      string
		fieldType schema.FieldType
	}{
		{tomato.ID, "Farbe & <Form>", schema.FieldSelect},
		{tomato.ID, `Ertrag; "kg"`, schema.FieldNumber},
		{tomato.ID, "Aussaat", schema.FieldMonths},
		{other.ID, "Kochtyp", schema.FieldText},
	}
	for _, a := range attrs {
		if _, err := sRepo.CreateAttribute(ctx, a.typeID, a.name, a.fieldType); err != nil {
			t.Fatal(err)
		}
	}

	want := []string{"Art", "Name", "Nummer", "Beschreibung", "Farbe & <Form>", `Ertrag; "kg"`, "Aussaat"}
	for _, format := range []string{"xlsx", "csv"} {
		path, err := svc.SaveTemplate(ctx, filepath.Join(t.TempDir(), "vorlage"), format, tomato.ID)
		if err != nil {
			t.Fatal(err)
		}
		tab, err := readTable(path)
		if err != nil {
			t.Fatalf("%s template is not readable: %v", format, err)
		}
		if !reflect.DeepEqual(tab.header, want) || len(tab.rows) != 0 {
			t.Errorf("%s template = %+v, want header %q", format, tab, want)
		}
	}

	// A deleted type leaves no file behind.
	path := filepath.Join(t.TempDir(), "vorlage.csv")
	if _, err := svc.SaveTemplate(ctx, path, "csv", 999); err == nil {
		t.Error("expected an error for an unknown type")
	}
	if _, err := os.Stat(path); err == nil {
		t.Error("a template was written for an unknown type")
	}
}

func TestAttributeColumns(t *testing.T) {
	header := []string{"Art", "Name", "Nummer", "Beschreibung", "Farbe", "Ertrag", "farbe", "Verfügbar"}
	cols, err := attributeColumns(header, Mapping{
		AvailableColumn: 7,
		Attributes:      []AttributeColumn{{Column: 5, FieldType: "number"}, {Column: 4, FieldType: "text"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(cols) != 2 || cols[0].name != "Farbe" || cols[1].name != "Ertrag" {
		t.Errorf("columns = %+v, want Farbe and Ertrag in file order", cols)
	}

	invalid := map[string]Mapping{
		"fixed column":   {AvailableColumn: descriptionColumn},
		"out of range":   {AvailableColumn: -1, Attributes: []AttributeColumn{{Column: 8, FieldType: "text"}}},
		"used twice":     {AvailableColumn: 7, Attributes: []AttributeColumn{{Column: 7, FieldType: "text"}}},
		"duplicate name": {AvailableColumn: -1, Attributes: []AttributeColumn{{Column: 4, FieldType: "text"}, {Column: 6, FieldType: "text"}}},
	}
	for name, m := range invalid {
		if _, err := attributeColumns(header, m); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}
