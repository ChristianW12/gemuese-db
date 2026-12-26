// Shared test data for the label specs. The types come from entry-list.test-data:
// Kartoffel (2) has Farbe (20), Kochtyp (21), Notiz (22); Tomate (1) has Farbe (10), Veredelt (11).
import type { ComponentFixture } from '@angular/core/testing';
import type { Entry, Summary } from '../entry/entry.service';
import { testEntries } from '../entry/entry-list/entry-list.test-data';
import { NO_IMAGE, newField } from './label-fields';
import { Kind, LabelField, SheetFormat, Template } from './label.service';

export const testFormats: SheetFormat[] = [
  {
    id: 1,
    name: '3 x 8',
    labelWidth: 70,
    labelHeight: 37,
    marginTop: 0.5,
    marginLeft: 0,
    marginRight: 0,
    marginBottom: 0.5,
    gapX: 0,
    gapY: 0,
    cutMarks: false,
    templateCount: 2,
  },
  {
    id: 2,
    name: 'Zum Ausschneiden',
    labelWidth: 90,
    labelHeight: 50,
    marginTop: 23.5,
    marginLeft: 15,
    marginRight: 15,
    marginBottom: 23.5,
    gapX: 0,
    gapY: 0,
    cutMarks: true,
    templateCount: 0,
  },
];

function template(
  id: number,
  name: string,
  data: Partial<Template>,
  fields: LabelField[] = [newField(Kind.KindName)],
): Template {
  return {
    id,
    name,
    sheetFormatId: 1,
    appliesToAll: true,
    plantTypeIds: [],
    padding: 2,
    image: NO_IMAGE,
    defaultForTypeIds: [],
    createdAt: '',
    updatedAt: '',
    ...data,
    fields: fields.map((f, i) => ({ ...f, id: id * 100 + i })),
  };
}

/** "Alle" applies to all types, "Tomaten" only to Tomate and is its default. */
export const testTemplates: Template[] = [
  template(1, 'Alle', {}),
  template(2, 'Tomaten', { appliesToAll: false, plantTypeIds: [1], defaultForTypeIds: [1] }, [
    newField(Kind.KindName),
    newField(Kind.KindAttribute, [10]),
  ]),
];

/** The full entry for one of testEntries, like EntryService.get returns it. */
export function testEntry(id: number): Entry {
  const s: Summary = testEntries.find((e) => e.id === id)!;
  return { ...s, description: '', images: [], createdAt: '' };
}

/** Renders, waits for the fake backend calls (chains of promises) and renders the result. */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  fixture.detectChanges();
}
