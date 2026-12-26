package label

import (
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"gemuese-db/internal/schema"
)

const (
	// A4 portrait in millimeters.
	pageWidth  = 210.0
	pageHeight = 297.0

	// tolerance absorbs rounding errors (margins from migration 009 are rounded to 0.01 mm).
	tolerance = 0.02

	maxNameLength  = 100
	maxTextLength  = 200
	minLabelSizeMM = 10
	maxFields      = 30
	minFontSize    = 4
	maxFontSize    = 72
	maxLines       = 20

	// Edge length of the cover image in millimeters.
	minImageSize     = 5
	maxImageSize     = 200
	defaultImageSize = 20

	// Small additional images below the cover image.
	maxSmallImages   = 5
	minSmallSize     = 4
	maxSmallSize     = 30
	defaultSmallSize = 8
)

// cleanFormat trims the name and checks that at least one label fits on an A4 sheet.
func cleanFormat(in SheetFormatInput) (SheetFormatInput, error) {
	var err error
	if in.Name, err = cleanName(in.Name); err != nil {
		return in, err
	}

	for _, v := range []float64{in.LabelWidth, in.LabelHeight, in.MarginTop, in.MarginLeft, in.MarginRight, in.MarginBottom, in.GapX, in.GapY} {
		if !finite(v) {
			return in, errors.New("Bitte nur gültige Zahlen eingeben")
		}
	}
	if in.LabelWidth < minLabelSizeMM || in.LabelHeight < minLabelSizeMM {
		return in, fmt.Errorf("Das Etikett muss mindestens %d x %d mm groß sein", minLabelSizeMM, minLabelSizeMM)
	}
	if in.MarginTop < 0 || in.MarginLeft < 0 || in.MarginRight < 0 || in.MarginBottom < 0 || in.GapX < 0 || in.GapY < 0 {
		return in, errors.New("Ränder und Abstände dürfen nicht negativ sein")
	}

	width := in.MarginLeft + in.LabelWidth + in.MarginRight
	if width > pageWidth+tolerance {
		return in, fmt.Errorf("Das Etikett passt mit den Rändern nicht auf ein A4-Blatt (%s mm von %s mm Breite)", formatMM(width), formatMM(pageWidth))
	}
	height := in.MarginTop + in.LabelHeight + in.MarginBottom
	if height > pageHeight+tolerance {
		return in, fmt.Errorf("Das Etikett passt mit den Rändern nicht auf ein A4-Blatt (%s mm von %s mm Höhe)", formatMM(height), formatMM(pageHeight))
	}
	return in, nil
}

// paddingFits reports whether the inner margin leaves room for content.
func paddingFits(padding float64, f SheetFormatInput) bool {
	return 2*padding < f.LabelWidth && 2*padding < f.LabelHeight
}

// cleanTemplate normalizes and checks a template against the current types.
// It returns only data that matters, e.g. no types when it applies to all.
func cleanTemplate(in TemplateInput, format SheetFormatInput, types []schema.PlantType) (TemplateInput, error) {
	var err error
	if in.Name, err = cleanName(in.Name); err != nil {
		return in, err
	}
	if !finite(in.Padding) || in.Padding < 0 {
		return in, errors.New("Der Innenabstand darf nicht negativ sein")
	}
	if !paddingFits(in.Padding, format) {
		return in, errors.New("Der Innenabstand lässt auf dem Etikett keinen Platz für Inhalt")
	}

	if in.Image, err = cleanImage(in.Image); err != nil {
		return in, err
	}

	if in.PlantTypeIDs, err = cleanScope(in, types); err != nil {
		return in, err
	}

	// Columns that may be used, with the type they belong to.
	inScope := map[int64]bool{}
	for _, id := range in.PlantTypeIDs {
		inScope[id] = true
	}
	typeOf := map[int64]int64{}
	for _, t := range types {
		if !in.AppliesToAll && !inScope[t.ID] {
			continue
		}
		for _, a := range t.Attributes {
			typeOf[a.ID] = t.ID
		}
	}

	in.Fields, err = cleanFields(in.Fields, typeOf)
	return in, err
}

// cleanImage checks the cover image and small image settings. Without a cover
// image the other settings do not matter and get their default values.
func cleanImage(in ImageSettings) (ImageSettings, error) {
	switch in.Position {
	case ImageNone:
		return ImageSettings{
			Position:      ImageNone,
			Size:          defaultImageSize,
			HideIfMissing: true,
			SmallCount:    0,
			SmallSize:     defaultSmallSize,
		}, nil
	case ImageLeft, ImageRight, ImageTop:
	default:
		return in, errors.New("Bitte eine gültige Position für das Bild wählen")
	}
	if !finite(in.Size) || in.Size < minImageSize || in.Size > maxImageSize {
		return in, fmt.Errorf("Das Bild muss zwischen %d und %d mm groß sein", minImageSize, maxImageSize)
	}
	if in.SmallCount < 0 || in.SmallCount > maxSmallImages {
		return in, fmt.Errorf("Es sind höchstens %d kleine Bilder möglich", maxSmallImages)
	}
	if in.SmallCount == 0 {
		in.SmallSize = defaultSmallSize
		return in, nil
	}
	if !finite(in.SmallSize) || in.SmallSize < minSmallSize || in.SmallSize > maxSmallSize {
		return in, fmt.Errorf("Die kleinen Bilder müssen zwischen %d und %d mm groß sein", minSmallSize, maxSmallSize)
	}
	return in, nil
}

// cleanScope checks the assigned types and removes duplicates.
func cleanScope(in TemplateInput, types []schema.PlantType) ([]int64, error) {
	if in.AppliesToAll {
		return []int64{}, nil
	}
	known := map[int64]bool{}
	for _, t := range types {
		known[t.ID] = true
	}
	ids := []int64{}
	seen := map[int64]bool{}
	for _, id := range in.PlantTypeIDs {
		if !known[id] {
			return nil, errors.New("Eine gewählte Art existiert nicht mehr. Bitte die Seite neu laden.")
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil, errors.New("Bitte mindestens eine Art wählen")
	}
	return ids, nil
}

// cleanFields checks the lines of a label. typeOf maps every column that may
// be used to its type.
func cleanFields(fields []FieldInput, typeOf map[int64]int64) ([]FieldInput, error) {
	if len(fields) == 0 {
		return nil, errors.New("Bitte mindestens ein Feld hinzufügen")
	}
	if len(fields) > maxFields {
		return nil, fmt.Errorf("Eine Vorlage darf höchstens %d Felder haben", maxFields)
	}

	out := make([]FieldInput, 0, len(fields))
	usedKinds := map[Kind]bool{}
	usedAttributes := map[int64]bool{}
	for _, f := range fields {
		if !f.Kind.valid() {
			return nil, errors.New("Die Vorlage enthält ein unbekanntes Feld")
		}
		if f.Kind != KindAttribute && f.Kind != KindText {
			if usedKinds[f.Kind] {
				return nil, errors.New("Jedes feste Feld darf nur einmal vorkommen")
			}
			usedKinds[f.Kind] = true
		}

		if f.Kind == KindText {
			f.Text = strings.TrimSpace(f.Text)
			if f.Text == "" {
				return nil, errors.New("Ein freier Text ist leer. Bitte ausfüllen oder entfernen.")
			}
			if len([]rune(f.Text)) > maxTextLength {
				return nil, fmt.Errorf("Ein freier Text darf höchstens %d Zeichen lang sein", maxTextLength)
			}
			f.ShowLabel = false
		} else {
			f.Text = ""
		}

		if f.Kind == KindAttribute {
			if len(f.AttributeIDs) == 0 {
				return nil, errors.New("Die Spalte eines Felds existiert nicht mehr. Bitte das Feld entfernen.")
			}
			usedTypes := map[int64]bool{}
			for _, id := range f.AttributeIDs {
				typeID, ok := typeOf[id]
				if !ok {
					return nil, errors.New("Eine Spalte passt nicht zu den gewählten Arten. Bitte die Seite neu laden.")
				}
				if usedAttributes[id] || usedTypes[typeID] {
					return nil, errors.New("Eine Spalte ist mehrfach zugeordnet. Bitte das doppelte Feld entfernen.")
				}
				usedAttributes[id] = true
				usedTypes[typeID] = true
			}
		} else {
			f.AttributeIDs = []int64{}
		}

		// The option has no effect on fields that always have a value.
		if !f.Kind.canBeMissing() {
			f.HideIfMissing = true
		}

		if !finite(f.FontSize) || f.FontSize < minFontSize || f.FontSize > maxFontSize {
			return nil, fmt.Errorf("Die Schriftgröße muss zwischen %d und %d pt liegen", minFontSize, maxFontSize)
		}
		if !f.Align.valid() {
			return nil, errors.New("Bitte eine gültige Ausrichtung wählen")
		}
		if f.MaxLines < 1 || f.MaxLines > maxLines {
			return nil, fmt.Errorf("Die Zeilenzahl eines Felds muss zwischen 1 und %d liegen", maxLines)
		}
		out = append(out, f)
	}
	return out, nil
}

// cleanName trims surrounding spaces and validates the length.
func cleanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", errors.New("Der Name darf nicht leer sein")
	}
	if len([]rune(name)) > maxNameLength {
		return "", fmt.Errorf("Der Name darf höchstens %d Zeichen lang sein", maxNameLength)
	}
	return name, nil
}

// finite reports whether v is a normal number (not NaN or infinite).
func finite(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0)
}

// formatMM formats a measure with a decimal comma and at most two decimals.
func formatMM(v float64) string {
	s := strconv.FormatFloat(math.Round(v*100)/100, 'f', -1, 64)
	return strings.ReplaceAll(s, ".", ",")
}
