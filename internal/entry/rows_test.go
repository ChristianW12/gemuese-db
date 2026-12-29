package entry

import (
	"testing"

	"gemuese-db/internal/schema"
)

func TestListByType(t *testing.T) {
	f := newFixture(t)
	tomato := f.newType(t, "Tomate")
	potato := f.newType(t, "Kartoffel")
	color := f.newAttr(t, tomato.ID, "Farbe", schema.FieldSelect)
	yield := f.newAttr(t, tomato.ID, "Ertrag", schema.FieldNumber)
	red := f.newOption(t, color.ID, "Rot")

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
		Values: []ValueInput{{AttributeID: color.ID, OptionID: &red.ID}, {AttributeID: yield.ID, Value: "3"}},
	})
	a := create(Input{Name: "ananas", PlantTypeID: tomato.ID})
	create(Input{Name: "Linda", PlantTypeID: potato.ID})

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
}
