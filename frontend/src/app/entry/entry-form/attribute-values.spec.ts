import type { Attribute } from '../../schema/schema.service';
import type { Entry, Summary } from '../entry.service';
import {
  hasFilledValues,
  suggestionKey,
  toValueInputs,
  valuesFromEntry,
  valueSuggestions,
} from './attribute-values';

// The field types are compared as strings, so plain values are enough here.
const color = {
  id: 1,
  plantTypeId: 1,
  name: 'Farbe',
  fieldType: 'select',
  sortOrder: 1,
  filledCount: 0,
  options: [{ id: 10, attributeId: 1, name: 'Rot', usageCount: 0 }],
} as unknown as Attribute;
const height = { ...color, id: 2, name: 'Höhe', fieldType: 'number', options: [] } as Attribute;

function entry(attributes: Entry['attributes']): Entry {
  return {
    id: 1,
    name: 'Ochsenherz',
    number: '',
    description: '',
    plantType: { id: 1, name: 'Tomate' },
    available: true,
    attributes,
    images: [],
    createdAt: '',
    updatedAt: '',
  };
}

describe('attribute-values', () => {
  it('reads select and text values of an entry', () => {
    const e = entry([
      { attributeId: 1, name: 'Farbe', fieldType: 'select', value: 'Rot', optionId: 10 },
      { attributeId: 2, name: 'Höhe', fieldType: 'number', value: '120', optionId: null },
    ] as Entry['attributes']);
    const v = valuesFromEntry(e);
    expect(v.options[1]).toEqual({ id: 10, name: 'Rot' });
    expect(v.text[2]).toBe('120');
    expect(hasFilledValues(e)).toBe(true);
  });

  it('shows stored decimal numbers with a German comma', () => {
    const e = entry([
      { attributeId: 2, name: 'Höhe', fieldType: 'number', value: '1.5', optionId: null },
    ] as Entry['attributes']);
    expect(valuesFromEntry(e).text[2]).toBe('1,5');
  });

  it('treats an entry with only empty attributes as unfilled', () => {
    const e = entry([
      { attributeId: 1, name: 'Farbe', fieldType: 'select', value: '', optionId: null },
    ] as Entry['attributes']);
    expect(valuesFromEntry(e).options[1]).toBeNull();
    expect(hasFilledValues(e)).toBe(false);
  });

  it('collects different text and number values across all types', () => {
    const value = (name: string, fieldType: string, v: string) => ({
      attributes: [{ attributeId: 1, name, fieldType, value: v, optionId: null }],
    });
    const found = valueSuggestions([
      value('Höhe', 'number', '1.5'),
      value('höhe', 'number', '1.5'),
      value('Höhe', 'text', 'hoch'),
      value('Farbe', 'select', 'Rot'),
    ] as unknown as Summary[]);
    expect(found.get(suggestionKey(height))).toEqual([{ name: '1,5' }]);
    expect(found.get(suggestionKey({ name: 'Höhe', fieldType: 'text' }))).toEqual([
      { name: 'hoch' },
    ]);
    expect(found.has(suggestionKey(color))).toBe(false);
  });

  it('sends one value per attribute of the current type only', () => {
    const values = {
      text: { 2: '1,5', 99: 'other type' },
      options: { 1: { id: 10, name: 'Rot' } },
    };
    expect(toValueInputs([color, height], values)).toEqual([
      { attributeId: 1, value: '', optionId: 10 },
      { attributeId: 2, value: '1,5', optionId: null },
    ]);
    // Unfilled fields are sent empty; the backend drops them.
    expect(toValueInputs([color, height], { text: {}, options: {} })).toEqual([
      { attributeId: 1, value: '', optionId: null },
      { attributeId: 2, value: '', optionId: null },
    ]);
  });
});
