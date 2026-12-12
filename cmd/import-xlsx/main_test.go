package main

import (
	"archive/zip"
	"context"
	"os"
	"path/filepath"
	"testing"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/image"
	"gemuese-db/internal/schema"
)

func TestImportXLSX(t *testing.T) {
	ctx := context.Background()

	db, err := database.OpenInMemory()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	imagesDir := t.TempDir()
	storage := image.NewStorage(imagesDir)
	imageRepo := image.NewRepository(db)
	schemaRepo := schema.NewRepository(db)
	schemaSvc := schema.NewService(db, schemaRepo)
	imageSvc := image.NewService(imageRepo, storage)
	entrySvc := entry.NewService(db, entry.NewRepository(db), schemaRepo, imageRepo, storage)

	xlsxPath := filepath.Join(t.TempDir(), "sample.xlsx")
	writeSampleXLSX(t, xlsxPath)

	stats, err := importXLSX(ctx, xlsxPath, schemaSvc, entrySvc, imageSvc, false)
	if err != nil {
		t.Fatalf("importXLSX: %v", err)
	}

	// One type "Aubergine" with the select attributes "Farbe" and "Gattung", one option each.
	if stats.Entries != 2 || stats.Images != 1 || stats.Types != 1 || stats.Attributes != 2 || stats.Options != 2 || stats.Skipped != 1 {
		t.Fatalf("unexpected stats: %+v", stats)
	}

	entries, err := entrySvc.List(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 {
		t.Fatalf("got %d entries, want 2", len(entries))
	}
	first := entries[0] // "Aubergine Black Beauty" sorts first
	if first.PlantType.Name != "Aubergine" || len(first.Attributes) != 2 ||
		first.Attributes[0].Value != "Violett" || first.Attributes[1].Value != "Solanum" {
		t.Errorf("unexpected first entry: %+v", first)
	}

	// Importing again without -append must refuse to duplicate data.
	if _, err := importXLSX(ctx, xlsxPath, schemaSvc, entrySvc, imageSvc, false); err == nil {
		t.Fatal("expected error when importing into non-empty database without append")
	}
}

func writeSampleXLSX(t *testing.T, dst string) {
	t.Helper()
	f, err := os.Create(dst)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)

	addFile := func(name, body string) {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}

	addFile("xl/sharedStrings.xml", `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>Name</t></si>
  <si><t>Bild</t></si>
  <si><t>Sorte</t></si>
  <si><t>Farbe</t></si>
  <si><t>Gattung</t></si>
  <si><t>Beschreibung</t></si>
  <si><t>Aubergine Black Beauty</t></si>
  <si><t>Aubergine</t></si>
  <si><t>Violett</t></si>
  <si><t>Solanum</t></si>
  <si><r><t>Dunkle </t></r><r><t>Frucht</t></r></si>
  <si><t>Aubergine Weiss</t></si>
</sst>`)

	addFile("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c>
      <c r="E1" t="s"><v>4</v></c>
      <c r="F1" t="s"><v>5</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>6</v></c>
      <c r="C2" t="s"><v>7</v></c>
      <c r="D2" t="s"><v>8</v></c>
      <c r="E2" t="s"><v>9</v></c>
      <c r="F2" t="s"><v>10</v></c>
    </row>
    <row r="3">
      <c r="A3" t="s"><v>11</v></c>
      <c r="C3" t="s"><v>7</v></c>
    </row>
    <row r="4"></row>
  </sheetData>
  <drawing r:id="rId1"/>
</worksheet>`)

	addFile("xl/worksheets/_rels/sheet1.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`)

	addFile("xl/drawings/drawing1.xml", `<?xml version="1.0" encoding="UTF-8"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>1</xdr:col><xdr:row>1</xdr:row></xdr:from>
    <xdr:pic><xdr:blipFill><a:blip r:embed="rIdImg1"/></xdr:blipFill></xdr:pic>
  </xdr:oneCellAnchor>
</xdr:wsDr>`)

	addFile("xl/drawings/_rels/drawing1.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.jpg"/>
</Relationships>`)

	addFile("xl/media/image1.jpg", "fake-jpeg-bytes")

	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
}
