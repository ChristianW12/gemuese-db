package entry

import (
	"strings"
	"testing"

	"gemuese-db/internal/schema"
)

func TestUpdateRowsCreatesOptions(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	red := f.newOption(t, color.ID, "Rot")
	ids := make([]int64, 3)
	for i, name := range []string{"A", "B", "C"} {
		e, err := f.svc.Create(f.ctx, Input{Name: name, PlantTypeID: tomato.ID})
		if err != nil {
			t.Fatal(err)
		}
		ids[i] = e.ID
	}
	row := func(i int, name, value string) RowInput {
		return RowInput{ID: ids[i], Name: name, Values: []ValueInput{{AttributeID: color.ID, Value: value}}}
	}
	options := func() []string {
		attrs, err := f.schema.ListTypes(f.ctx)
		if err != nil {
			t.Fatal(err)
		}
		names := []string{}
		for _, o := range attrs[0].Attributes[0].Options {
			names = append(names, o.Name)
		}
		return names
	}

	// A failing row also takes back the options created before it.
	if err := f.svc.UpdateRows(f.ctx, tomato.ID, []RowInput{row(0, "A", "Pink"), row(1, " ", "Pink")}); err == nil {
		t.Fatal("expected an error for a missing name")
	}
	if err := f.svc.UpdateRows(f.ctx, tomato.ID, []RowInput{row(0, "A", strings.Repeat("x", 101))}); err == nil || !strings.Contains(err.Error(), "Farbe") {
		t.Errorf("too long option name: error = %v, want one that names the column", err)
	}
	if got := options(); len(got) != 1 {
		t.Fatalf("options = %q, want only Rot", got)
	}

	// Known names are found regardless of case, new ones are created only once.
	err := f.svc.UpdateRows(f.ctx, tomato.ID, []RowInput{row(0, "A", " rot "), row(1, "B", "Grün"), row(2, "C", "GRÜN")})
	if err != nil {
		t.Fatal(err)
	}
	if got := options(); len(got) != 2 || got[0] != "Grün" || got[1] != "Rot" {
		t.Errorf("options = %q, want Grün and Rot", got)
	}
	for i, want := range []string{"Rot", "Grün", "Grün"} {
		e, err := f.svc.Get(f.ctx, ids[i])
		if err != nil {
			t.Fatal(err)
		}
		if got := values(e.Attributes)["Farbe"]; got != want {
			t.Errorf("%s: Farbe = %q, want %q", e.Name, got, want)
		}
		if i == 0 && *e.Attributes[0].OptionID != red.ID {
			t.Errorf("the existing option was not used")
		}
	}
}

func TestListByTypeAndUpdateRows(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	potato := f.newType(t, "Kartoffel")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	yield := f.newAttr(t, tomato.ID, "Ertrag", schema.FieldNumber)
	red := f.newOption(t, color.ID, "Rot")
	images := f.importImages(t, 2)

	create := func(in Input) Entry {
		t.Helper()
		e, err := f.svc.Create(f.ctx, in)
		if err != nil {
			t.Fatal(err)
		}
		return e
	}
	b := create(Input{
		Name: "Berner Rose", Number: "T-02", Description: "Zeile 1\nZeile 2", PlantTypeID: tomato.ID, Available: true,
		Values:   []ValueInput{{AttributeID: color.ID, OptionID: &red.ID}, {AttributeID: yield.ID, Value: "3"}},
		ImageIDs: images,
	})
	a := create(Input{Name: "ananas", PlantTypeID: tomato.ID})
	other := create(Input{Name: "Linda", PlantTypeID: potato.ID})

	rows, err := f.svc.ListByType(f.ctx, tomato.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0].ID != a.ID || rows[1].ID != b.ID {
		t.Fatalf("rows = %+v, want ananas and Berner Rose", rows)
	}
	if r := rows[1]; r.Number != "T-02" || r.Description != "Zeile 1\nZeile 2" || !r.Available ||
		values(r.Attributes)["Farbe"] != "Rot" || values(r.Attributes)["Ertrag"] != "3" {
		t.Errorf("unexpected row: %+v", r)
	}
	if rows[0].Attributes == nil || len(rows[0].Attributes) != 0 {
		t.Errorf("empty attributes = %#v, want an empty list", rows[0].Attributes)
	}

	// Both rows change together; an attribute without a value is cleared.
	err = f.svc.UpdateRows(f.ctx, tomato.ID, []RowInput{
		{ID: a.ID, Name: " Ananas ", Number: "T-01", Available: true, Values: []ValueInput{{AttributeID: yield.ID, Value: "4,5"}}},
		{ID: b.ID, Name: "Berner Rose", Values: []ValueInput{{AttributeID: color.ID}, {AttributeID: yield.ID, Value: "7"}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	gotA, _ := f.svc.Get(f.ctx, a.ID)
	if gotA.Name != "Ananas" || gotA.Number != "T-01" || !gotA.Available || values(gotA.Attributes)["Ertrag"] != "4.5" {
		t.Errorf("first row not saved: %+v", gotA)
	}
	gotB, _ := f.svc.Get(f.ctx, b.ID)
	if gotB.Available || gotB.Description != "" || values(gotB.Attributes)["Farbe"] != "" || values(gotB.Attributes)["Ertrag"] != "7" {
		t.Errorf("second row not saved: %+v", gotB)
	}
	// Type and images are not part of the table and must stay.
	if gotB.PlantType.ID != tomato.ID || len(gotB.Images) != 2 || !gotB.Images[0].IsCover {
		t.Errorf("type or images changed: %+v", gotB)
	}

	// One bad row rejects all of them, and the message names the entry.
	valid := RowInput{ID: a.ID, Name: "Geändert"}
	cases := map[string]struct {
		row     RowInput
		wantErr string
	}{
		"invalid value":   {RowInput{ID: b.ID, Name: "Berner Rose", Values: []ValueInput{{AttributeID: yield.ID, Value: "viel"}}}, "Berner Rose: "},
		"missing name":    {RowInput{ID: b.ID, Name: " "}, "Bitte einen Namen eingeben"},
		"other type":      {RowInput{ID: other.ID, Name: "Linda"}, "anderen Art"},
		"deleted entry":   {RowInput{ID: 999, Name: "Weg"}, "Weg: Der Eintrag existiert nicht mehr"},
		"wrong attribute": {RowInput{ID: b.ID, Name: "Berner Rose", Values: []ValueInput{{AttributeID: 999, Value: "x"}}}, "Berner Rose: "},
	}
	for name, c := range cases {
		err := f.svc.UpdateRows(f.ctx, tomato.ID, []RowInput{valid, c.row})
		if err == nil || !strings.Contains(err.Error(), c.wantErr) {
			t.Errorf("%s: error = %v, want %q", name, err, c.wantErr)
		}
		if got, _ := f.svc.Get(f.ctx, a.ID); got.Name != "Ananas" || values(got.Attributes)["Ertrag"] != "4.5" {
			t.Errorf("%s: the valid row was saved anyway: %+v", name, got)
		}
	}
	if err := f.svc.UpdateRows(f.ctx, 999, nil); err == nil {
		t.Error("expected an error for an unknown type")
	}
}
