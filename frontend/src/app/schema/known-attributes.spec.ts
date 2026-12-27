import { testTypes } from '../entry/entry-list/entry-list.test-data';
import { knownAttributes, optionNamesOfOtherTypes, usageText } from './known-attributes';

describe('known-attributes', () => {
  it('lists every column once with the types that have it', () => {
    const known = knownAttributes(testTypes);
    expect(known.map((k) => k.name)).toEqual(['Farbe', 'Kochtyp', 'Notiz', 'Veredelt']);
    expect(known[0].typeNames).toEqual(['Kartoffel', 'Tomate']);
    expect(usageText(known[0])).toBe('Auswahl bei Kartoffel, Tomate');
    expect(usageText({ ...known[0], typeNames: ['A', 'B', 'C', 'D'] })).toBe(
      'Auswahl bei A, B und 2 weiteren',
    );
  });

  it('keeps equal names with different field types apart', () => {
    const [potato, tomato] = testTypes;
    const color = { ...tomato.attributes![0], name: 'farbe', fieldType: 'text' };
    const known = knownAttributes([
      potato,
      { ...tomato, attributes: [color] } as unknown as typeof tomato,
    ]);
    expect(known.filter((k) => k.name.toLowerCase() === 'farbe')).toHaveLength(2);
  });

  it('finds select values that only other types have', () => {
    const [potato, tomato] = testTypes;
    expect(optionNamesOfOtherTypes(testTypes, potato.attributes![0])).toEqual([
      'Gelb',
      'Unbenutzt',
    ]);
    expect(optionNamesOfOtherTypes(testTypes, tomato.attributes![0])).toEqual([]);
  });
});
