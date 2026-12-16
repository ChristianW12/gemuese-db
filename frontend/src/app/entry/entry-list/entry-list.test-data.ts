// Shared test data for entry-filter.spec.ts and entry-list.spec.ts.
// Field types are compared as strings, so plain values are cast to the binding types.
import type { PlantType } from '../../schema/schema.service';
import type { AttributeValue, Summary } from '../entry.service';

function val(
  attributeId: number,
  name: string,
  fieldType: string,
  value: string,
  optionId: number | null = null,
): AttributeValue {
  return { attributeId, name, fieldType, value, optionId } as unknown as AttributeValue;
}

function summary(
  id: number,
  name: string,
  type: [number, string],
  attributes: AttributeValue[],
  available = true,
  number = '',
): Summary {
  return {
    id,
    name,
    number,
    plantType: { id: type[0], name: type[1] },
    attributes,
    available,
    coverUrl: '',
    imageCount: 0,
    updatedAt: '',
  };
}

function option(id: number, attributeId: number, name: string, usageCount = 1) {
  return { id, attributeId, name, usageCount };
}

/** Two types, sorted by name like the backend sends them. */
export const testTypes = [
  {
    id: 2,
    name: 'Kartoffel',
    entryCount: 2,
    attributes: [
      {
        id: 20,
        plantTypeId: 2,
        name: 'Farbe',
        fieldType: 'select',
        sortOrder: 1,
        filledCount: 1,
        options: [option(200, 20, 'Rot')],
      },
      {
        id: 21,
        plantTypeId: 2,
        name: 'Kochtyp',
        fieldType: 'select',
        sortOrder: 2,
        filledCount: 1,
        options: [option(210, 21, 'festkochend')],
      },
      {
        id: 22,
        plantTypeId: 2,
        name: 'Notiz',
        fieldType: 'text',
        sortOrder: 3,
        filledCount: 1,
        options: [],
      },
    ],
  },
  {
    id: 1,
    name: 'Tomate',
    entryCount: 2,
    attributes: [
      {
        id: 10,
        plantTypeId: 1,
        name: 'Farbe',
        fieldType: 'select',
        sortOrder: 1,
        filledCount: 2,
        options: [option(101, 10, 'Gelb'), option(100, 10, 'Rot'), option(102, 10, 'Unbenutzt', 0)],
      },
      {
        id: 11,
        plantTypeId: 1,
        name: 'Veredelt',
        fieldType: 'boolean',
        sortOrder: 2,
        filledCount: 2,
        options: [],
      },
    ],
  },
] as unknown as PlantType[];

/** Entries sorted by name like the backend sends them. */
export const testEntries: Summary[] = [
  summary(
    3,
    'Afra',
    [2, 'Kartoffel'],
    [
      val(20, 'Farbe', 'select', 'Rot', 200),
      val(21, 'Kochtyp', 'select', 'festkochend', 210),
      val(22, 'Notiz', 'text', 'lagert gut'),
    ],
  ),
  summary(
    2,
    'Goldene Königin',
    [1, 'Tomate'],
    [val(10, 'Farbe', 'select', 'Gelb', 101), val(11, 'Veredelt', 'boolean', '0')],
  ),
  summary(4, 'Linda', [2, 'Kartoffel'], [], false, 'K-04'),
  summary(
    1,
    'Ochsenherz',
    [1, 'Tomate'],
    [val(10, 'Farbe', 'select', 'Rot', 100), val(11, 'Veredelt', 'boolean', '1')],
  ),
];
