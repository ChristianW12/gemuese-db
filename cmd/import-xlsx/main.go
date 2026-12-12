// Command import-xlsx imports fruit and vegetable entries including embedded
// images from an Excel workbook (.xlsx) into the local gemuese-db SQLite
// database and images directory.
package main

import (
	"archive/zip"
	"context"
	"encoding/xml"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/image"
	"gemuese-db/internal/paths"
	"gemuese-db/internal/schema"
)

// fallbackType is used for rows without a value in the "Sorte" column,
// because every entry needs a type.
const fallbackType = "Allgemein"

// Stats summarizes how many records were created during an import run.
type Stats struct {
	Entries    int
	Images     int
	Types      int // plant types (from the "Sorte" column)
	Attributes int // select attributes "Farbe" and "Gattung" per type
	Options    int // values of these attributes
	Skipped    int
}

func main() {
	xlsxPath := flag.String("file", "", "Path to the .xlsx file to import")
	dbPath := flag.String("db", "", "Optional custom SQLite database path (defaults to app data dir)")
	imagesDir := flag.String("images", "", "Optional custom images directory (defaults to app data dir)")
	appendExisting := flag.Bool("append", false, "Import even if the database already contains entries")
	flag.Parse()

	if strings.TrimSpace(*xlsxPath) == "" {
		log.Fatal("missing required -file flag (path to .xlsx workbook)")
	}

	targetDB := strings.TrimSpace(*dbPath)
	targetImages := strings.TrimSpace(*imagesDir)
	if targetDB == "" || targetImages == "" {
		resolved, err := paths.Resolve()
		if err != nil {
			log.Fatalf("resolve app paths: %v", err)
		}
		if targetDB == "" {
			targetDB = resolved.Database
		}
		if targetImages == "" {
			targetImages = resolved.Images
		}
	}
	if err := os.MkdirAll(targetImages, 0o755); err != nil {
		log.Fatalf("create images directory: %v", err)
	}

	db, err := database.Open(targetDB)
	if err != nil {
		log.Fatalf("open database: %v", err)
	}
	defer db.Close()

	storage := image.NewStorage(targetImages)
	imageRepo := image.NewRepository(db)
	schemaRepo := schema.NewRepository(db)
	schemaSvc := schema.NewService(db, schemaRepo)
	imageSvc := image.NewService(imageRepo, storage)
	entrySvc := entry.NewService(db, entry.NewRepository(db), schemaRepo, imageRepo, storage)

	ctx := context.Background()
	log.Printf("Importing %q into %s ...", *xlsxPath, targetDB)

	stats, err := importXLSX(ctx, *xlsxPath, schemaSvc, entrySvc, imageSvc, *appendExisting)
	if err != nil {
		log.Fatalf("import failed: %v", err)
	}

	log.Printf(
		"Import complete: %d entries, %d images, %d types, %d attributes, %d options (%d empty rows skipped)",
		stats.Entries, stats.Images, stats.Types, stats.Attributes, stats.Options, stats.Skipped,
	)
}

// importXLSX reads the first worksheet and its drawing anchors from xlsxPath
// and creates types, attributes, options, image copies, and entries through
// the domain services. "Sorte" becomes the type; "Farbe" and "Gattung" become
// select attributes of that type.
func importXLSX(
	ctx context.Context,
	xlsxPath string,
	schemaSvc *schema.Service,
	entrySvc *entry.Service,
	imageSvc *image.Service,
	appendExisting bool,
) (Stats, error) {
	var stats Stats

	existing, err := entrySvc.List(ctx)
	if err != nil {
		return stats, fmt.Errorf("check existing entries: %w", err)
	}
	if len(existing) > 0 && !appendExisting {
		return stats, fmt.Errorf("database already contains %d entries (use -append to add anyway)", len(existing))
	}

	zr, err := zip.OpenReader(xlsxPath)
	if err != nil {
		return stats, fmt.Errorf("open xlsx archive: %w", err)
	}
	defer zr.Close()

	files := indexZipFiles(zr.File)

	sharedStrings, err := readSharedStrings(files)
	if err != nil {
		return stats, err
	}

	sheetPath, err := findFirstSheetPath(files)
	if err != nil {
		return stats, err
	}

	sheet, err := readWorksheet(files, sheetPath)
	if err != nil {
		return stats, err
	}

	imagesByRow, err := readRowImages(files, sheetPath, sheet.Drawing)
	if err != nil {
		return stats, err
	}

	// Seed case-insensitive lookup caches with the existing schema.
	types, err := schemaSvc.ListTypes(ctx)
	if err != nil {
		return stats, fmt.Errorf("load types: %w", err)
	}
	typeIDs := map[string]int64{}           // type name -> id
	attrIDs := map[int64]map[string]int64{} // type id -> attribute name -> id
	optIDs := map[int64]map[string]int64{}  // attribute id -> option name -> id
	for _, t := range types {
		typeIDs[strings.ToLower(t.Name)] = t.ID
		attrIDs[t.ID] = map[string]int64{}
		for _, a := range t.Attributes {
			attrIDs[t.ID][strings.ToLower(a.Name)] = a.ID
			optIDs[a.ID] = map[string]int64{}
			for _, o := range a.Options {
				optIDs[a.ID][strings.ToLower(o.Name)] = o.ID
			}
		}
	}

	// ensureType returns the id of the type, creating it if needed.
	ensureType := func(name string) (int64, error) {
		if name == "" {
			name = fallbackType
		}
		key := strings.ToLower(name)
		if id, ok := typeIDs[key]; ok {
			return id, nil
		}
		t, err := schemaSvc.CreateType(ctx, name)
		if err != nil {
			return 0, fmt.Errorf("create type %q: %w", name, err)
		}
		typeIDs[key] = t.ID
		attrIDs[t.ID] = map[string]int64{}
		stats.Types++
		return t.ID, nil
	}

	// selectValue returns the value for a select attribute of the type,
	// creating attribute and option if needed. Empty values return nil.
	selectValue := func(typeID int64, attrName, raw string) (*entry.ValueInput, error) {
		value := strings.TrimSpace(raw)
		if value == "" {
			return nil, nil
		}
		attrKey := strings.ToLower(attrName)
		attrID, ok := attrIDs[typeID][attrKey]
		if !ok {
			a, err := schemaSvc.CreateAttribute(ctx, typeID, attrName, schema.FieldSelect)
			if err != nil {
				return nil, fmt.Errorf("create attribute %q: %w", attrName, err)
			}
			attrID = a.ID
			attrIDs[typeID][attrKey] = attrID
			optIDs[attrID] = map[string]int64{}
			stats.Attributes++
		}
		optKey := strings.ToLower(value)
		optID, ok := optIDs[attrID][optKey]
		if !ok {
			o, err := schemaSvc.CreateOption(ctx, attrID, value)
			if err != nil {
				return nil, fmt.Errorf("create option %q: %w", value, err)
			}
			optID = o.ID
			optIDs[attrID][optKey] = optID
			stats.Options++
		}
		return &entry.ValueInput{AttributeID: attrID, OptionID: &optID}, nil
	}

	tempDir, err := os.MkdirTemp("", "gemuese-import-*")
	if err != nil {
		return stats, fmt.Errorf("create temp dir: %w", err)
	}
	defer os.RemoveAll(tempDir)

	cols := defaultColumnMap()
	prevRowNum := 0

	for i, row := range sheet.Rows {
		rowNum := row.Num
		if rowNum == 0 {
			rowNum = prevRowNum + 1
		}
		prevRowNum = rowNum

		values := extractRowValues(row, sharedStrings)

		// Treat the first row as header row if it labels known German columns.
		if i == 0 && looksLikeHeader(values) {
			cols = detectColumnMap(values)
			continue
		}

		name := strings.TrimSpace(values[cols.name])
		variety := strings.TrimSpace(values[cols.variety])
		color := strings.TrimSpace(values[cols.color])
		genus := strings.TrimSpace(values[cols.genus])
		description := strings.TrimSpace(values[cols.description])
		mediaPaths := imagesByRow[rowNum]

		if name == "" {
			if variety == "" && color == "" && genus == "" && description == "" && len(mediaPaths) == 0 {
				stats.Skipped++
				continue
			}
			log.Printf("skipping row %d: missing entry name", rowNum)
			stats.Skipped++
			continue
		}

		typeID, err := ensureType(variety)
		if err != nil {
			return stats, fmt.Errorf("row %d: %w", rowNum, err)
		}
		var attrValues []entry.ValueInput
		for _, attr := range []struct{ name, value string }{{"Farbe", color}, {"Gattung", genus}} {
			v, err := selectValue(typeID, attr.name, attr.value)
			if err != nil {
				return stats, fmt.Errorf("row %d: %w", rowNum, err)
			}
			if v != nil {
				attrValues = append(attrValues, *v)
			}
		}

		imageIDs, err := importRowImages(ctx, files, tempDir, rowNum, mediaPaths, imageSvc)
		if err != nil {
			return stats, fmt.Errorf("row %d (%s): %w", rowNum, name, err)
		}

		_, err = entrySvc.Create(ctx, entry.Input{
			Name:        name,
			Description: description,
			PlantTypeID: typeID,
			Available:   true, // imported entries start as available
			Values:      attrValues,
			ImageIDs:    imageIDs,
		})
		if err != nil {
			_ = imageSvc.Discard(ctx, imageIDs)
			return stats, fmt.Errorf("row %d (%s): %w", rowNum, name, err)
		}

		stats.Entries++
		stats.Images += len(imageIDs)
		if stats.Entries%200 == 0 {
			log.Printf("Progress: %d entries imported ...", stats.Entries)
		}
	}

	return stats, nil
}

// importRowImages extracts the row's media entries to temp files and imports
// them via image.Service so file validation and naming follow standard rules.
func importRowImages(
	ctx context.Context,
	files map[string]*zip.File,
	tempDir string,
	rowNum int,
	mediaPaths []string,
	imageSvc *image.Service,
) ([]int64, error) {
	if len(mediaPaths) == 0 {
		return nil, nil
	}

	extracted := make([]string, 0, len(mediaPaths))
	defer func() {
		for _, p := range extracted {
			_ = os.Remove(p)
		}
	}()

	for idx, mediaPath := range mediaPaths {
		zf, ok := files[mediaPath]
		if !ok {
			return nil, fmt.Errorf("referenced media %q not found in archive", mediaPath)
		}
		ext := strings.ToLower(path.Ext(mediaPath))
		dst := filepath.Join(tempDir, fmt.Sprintf("row_%d_%d%s", rowNum, idx, ext))
		if err := extractZipEntry(zf, dst); err != nil {
			return nil, fmt.Errorf("extract %s: %w", mediaPath, err)
		}
		extracted = append(extracted, dst)
	}

	res, err := imageSvc.Import(ctx, extracted)
	if err != nil {
		return nil, err
	}
	if len(res.Errors) > 0 {
		ids := make([]int64, len(res.Images))
		for i, img := range res.Images {
			ids[i] = img.ID
		}
		_ = imageSvc.Discard(ctx, ids)
		return nil, errors.New(strings.Join(res.Errors, "; "))
	}

	ids := make([]int64, len(res.Images))
	for i, img := range res.Images {
		ids[i] = img.ID
	}
	return ids, nil
}

func extractZipEntry(zf *zip.File, dst string) error {
	rc, err := zf.Open()
	if err != nil {
		return err
	}
	defer rc.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, rc); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

// columnMap maps logical entry fields to Excel column letters (e.g. "A", "C").
type columnMap struct {
	name        string
	variety     string
	color       string
	genus       string
	description string
}

func defaultColumnMap() columnMap {
	return columnMap{
		name:        "A",
		variety:     "C",
		color:       "D",
		genus:       "E",
		description: "F",
	}
}

func looksLikeHeader(values map[string]string) bool {
	for _, v := range values {
		if strings.EqualFold(strings.TrimSpace(v), "name") {
			return true
		}
	}
	return false
}

func detectColumnMap(values map[string]string) columnMap {
	cm := defaultColumnMap()
	for col, raw := range values {
		switch strings.ToLower(strings.TrimSpace(raw)) {
		case "name":
			cm.name = col
		case "sorte":
			cm.variety = col
		case "farbe":
			cm.color = col
		case "gattung":
			cm.genus = col
		case "beschreibung":
			cm.description = col
		}
	}
	return cm
}

// --- Minimal OpenXML (.xlsx) reader structures ---

type xmlRelationships struct {
	Items []xmlRelationship `xml:"Relationship"`
}

type xmlRelationship struct {
	ID     string `xml:"Id,attr"`
	Type   string `xml:"Type,attr"`
	Target string `xml:"Target,attr"`
}

type xmlWorkbook struct {
	Sheets []xmlSheetRef `xml:"sheets>sheet"`
}

type xmlSheetRef struct {
	Name  string     `xml:"name,attr"`
	Attrs []xml.Attr `xml:",any,attr"`
}

type xmlSST struct {
	Items []xmlSI `xml:"si"`
}

type xmlSI struct {
	Text *string  `xml:"t"`
	Runs []xmlRun `xml:"r"`
}

type xmlRun struct {
	Text string `xml:"t"`
}

func (si xmlSI) String() string {
	if len(si.Runs) > 0 {
		var b strings.Builder
		for _, r := range si.Runs {
			b.WriteString(r.Text)
		}
		return b.String()
	}
	if si.Text != nil {
		return *si.Text
	}
	return ""
}

type xmlWorksheet struct {
	Rows    []xmlRow    `xml:"sheetData>row"`
	Drawing *xmlDrawing `xml:"drawing"`
}

type xmlDrawing struct {
	Attrs []xml.Attr `xml:",any,attr"`
}

type xmlRow struct {
	Num   int       `xml:"r,attr"`
	Cells []xmlCell `xml:"c"`
}

type xmlCell struct {
	Ref    string `xml:"r,attr"`
	Type   string `xml:"t,attr"`
	Value  string `xml:"v"`
	Inline *xmlSI `xml:"is"`
}

type xmlWsDr struct {
	OneCellAnchors []xmlAnchor `xml:"oneCellAnchor"`
	TwoCellAnchors []xmlAnchor `xml:"twoCellAnchor"`
}

type xmlAnchor struct {
	From xmlMarker `xml:"from"`
	Blip *xmlBlip  `xml:"pic>blipFill>blip"`
}

type xmlMarker struct {
	Col int `xml:"col"`
	Row int `xml:"row"`
}

type xmlBlip struct {
	Attrs []xml.Attr `xml:",any,attr"`
}

func indexZipFiles(entries []*zip.File) map[string]*zip.File {
	m := make(map[string]*zip.File, len(entries))
	for _, f := range entries {
		norm := strings.TrimPrefix(strings.ReplaceAll(f.Name, "\\", "/"), "/")
		m[norm] = f
	}
	return m
}

func decodeXMLFile(zf *zip.File, dst any) error {
	rc, err := zf.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	return xml.NewDecoder(rc).Decode(dst)
}

func readSharedStrings(files map[string]*zip.File) ([]string, error) {
	zf, ok := files["xl/sharedStrings.xml"]
	if !ok {
		return nil, nil
	}
	var sst xmlSST
	if err := decodeXMLFile(zf, &sst); err != nil {
		return nil, fmt.Errorf("parse sharedStrings.xml: %w", err)
	}
	out := make([]string, len(sst.Items))
	for i, item := range sst.Items {
		out[i] = item.String()
	}
	return out, nil
}

func findFirstSheetPath(files map[string]*zip.File) (string, error) {
	wbFile, hasWB := files["xl/workbook.xml"]
	relsFile, hasRels := files["xl/_rels/workbook.xml.rels"]
	if hasWB && hasRels {
		var wb xmlWorkbook
		var rels xmlRelationships
		if err := decodeXMLFile(wbFile, &wb); err == nil && len(wb.Sheets) > 0 {
			if err := decodeXMLFile(relsFile, &rels); err == nil {
				rid := findAttrLocal(wb.Sheets[0].Attrs, "id")
				for _, rel := range rels.Items {
					if rel.ID == rid {
						p := resolveRelTarget("xl", rel.Target)
						if _, ok := files[p]; ok {
							return p, nil
						}
					}
				}
			}
		}
	}
	if _, ok := files["xl/worksheets/sheet1.xml"]; ok {
		return "xl/worksheets/sheet1.xml", nil
	}
	return "", errors.New("no worksheet found in xlsx archive")
}

func readWorksheet(files map[string]*zip.File, sheetPath string) (xmlWorksheet, error) {
	var ws xmlWorksheet
	zf, ok := files[sheetPath]
	if !ok {
		return ws, fmt.Errorf("worksheet %q not found", sheetPath)
	}
	if err := decodeXMLFile(zf, &ws); err != nil {
		return ws, fmt.Errorf("parse %s: %w", sheetPath, err)
	}
	return ws, nil
}

// readRowImages resolves drawing anchors to 1-based Excel row numbers and
// archive media paths (e.g. row 2 -> ["xl/media/image16.jpg"]).
func readRowImages(files map[string]*zip.File, sheetPath string, drawingRef *xmlDrawing) (map[int][]string, error) {
	drawingPath := resolveDrawingPath(files, sheetPath, drawingRef)
	if drawingPath == "" {
		return nil, nil
	}

	drawingFile, ok := files[drawingPath]
	if !ok {
		return nil, nil
	}

	relsPath := path.Join(path.Dir(drawingPath), "_rels", path.Base(drawingPath)+".rels")
	relsFile, ok := files[relsPath]
	if !ok {
		return nil, nil
	}

	var rels xmlRelationships
	if err := decodeXMLFile(relsFile, &rels); err != nil {
		return nil, fmt.Errorf("parse %s: %w", relsPath, err)
	}
	targetByID := make(map[string]string, len(rels.Items))
	baseDir := path.Dir(drawingPath)
	for _, r := range rels.Items {
		targetByID[r.ID] = resolveRelTarget(baseDir, r.Target)
	}

	var dr xmlWsDr
	if err := decodeXMLFile(drawingFile, &dr); err != nil {
		return nil, fmt.Errorf("parse %s: %w", drawingPath, err)
	}

	byRow := make(map[int][]string)
	addAnchors := func(anchors []xmlAnchor) {
		for _, a := range anchors {
			if a.Blip == nil {
				continue
			}
			rid := findAttrLocal(a.Blip.Attrs, "embed")
			mediaPath, ok := targetByID[rid]
			if !ok || mediaPath == "" {
				continue
			}
			// Drawing row indices are 0-based; worksheet row numbers are 1-based.
			excelRow := a.From.Row + 1
			byRow[excelRow] = append(byRow[excelRow], mediaPath)
		}
	}
	addAnchors(dr.OneCellAnchors)
	addAnchors(dr.TwoCellAnchors)

	return byRow, nil
}

func resolveDrawingPath(files map[string]*zip.File, sheetPath string, drawingRef *xmlDrawing) string {
	if drawingRef != nil {
		rid := findAttrLocal(drawingRef.Attrs, "id")
		sheetRelsPath := path.Join(path.Dir(sheetPath), "_rels", path.Base(sheetPath)+".rels")
		if relsFile, ok := files[sheetRelsPath]; ok {
			var rels xmlRelationships
			if err := decodeXMLFile(relsFile, &rels); err == nil {
				baseDir := path.Dir(sheetPath)
				for _, r := range rels.Items {
					if r.ID == rid {
						return resolveRelTarget(baseDir, r.Target)
					}
				}
			}
		}
	}
	if _, ok := files["xl/drawings/drawing1.xml"]; ok {
		return "xl/drawings/drawing1.xml"
	}
	return ""
}

func resolveRelTarget(baseDir, target string) string {
	target = strings.ReplaceAll(target, "\\", "/")
	if strings.HasPrefix(target, "/") {
		return strings.TrimPrefix(path.Clean(target), "/")
	}
	return path.Clean(path.Join(baseDir, target))
}

func findAttrLocal(attrs []xml.Attr, local string) string {
	for _, a := range attrs {
		if a.Name.Local == local {
			return a.Value
		}
	}
	return ""
}

func extractRowValues(row xmlRow, sharedStrings []string) map[string]string {
	out := make(map[string]string, len(row.Cells))
	for idx, c := range row.Cells {
		col := columnLetters(c.Ref)
		if col == "" {
			col = indexToColumn(idx)
		}
		out[col] = resolveCellText(c, sharedStrings)
	}
	return out
}

func resolveCellText(c xmlCell, sharedStrings []string) string {
	switch c.Type {
	case "s":
		idx, err := strconv.Atoi(strings.TrimSpace(c.Value))
		if err != nil || idx < 0 || idx >= len(sharedStrings) {
			return ""
		}
		return sharedStrings[idx]
	case "inlineStr":
		if c.Inline != nil {
			return c.Inline.String()
		}
		return ""
	default:
		if c.Inline != nil {
			return c.Inline.String()
		}
		return c.Value
	}
}

func columnLetters(cellRef string) string {
	var end int
	for end < len(cellRef) {
		ch := cellRef[end]
		if (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') {
			end++
			continue
		}
		break
	}
	return strings.ToUpper(cellRef[:end])
}

func indexToColumn(idx int) string {
	var cols []byte
	for idx >= 0 {
		cols = append([]byte{byte('A' + (idx % 26))}, cols...)
		idx = idx/26 - 1
	}
	return string(cols)
}
