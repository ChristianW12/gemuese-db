import type { PlantType } from '../../schema/schema.service';
import type { Summary } from '../entry.service';
import {
  activeFilters,
  attributeSections,
  cardText,
  emptySelection,
  hasSelection,
  matchesSelection,
  searchText,
  pruneSelection,
  toggleAttribute,
  toggleType,
  typeSection,
} from './entry-filter';
import { testEntries, testTypes } from './entry-list.test-data';

// testEntries in order: 3 Afra (Kartoffel), 2 Goldene Königin (Tomate),
// 4 Linda (Kartoffel), 1 Ochsenherz (Tomate).
const ids = (list: Summary[]) => list.map((e) => e.id);

describe('entry-filter', () => {
  it('lists the used types with counts, sorted by name', () => {
    expect(typeSection(testEntries).options).toEqual([
      { key: '2', label: 'Kartoffel', count: 2 },
      { key: '1', label: 'Tomate', count: 2 },
    ]);
  });

  it('shows attribute sections only for selected types', () => {
    expect(attributeSections(testEntries, testTypes, new Set())).toEqual([]);

    const sections = attributeSections(testEntries, testTypes, new Set([1]));
    expect(sections.map((s) => s.title)).toEqual(['Farbe', 'Veredelt']);
    // Unused options are not offered; Ja/Nein for boolean columns.
    expect(sections[0].options).toEqual([
      { key: '101', label: 'Gelb', count: 1 },
      { key: '100', label: 'Rot', count: 1 },
    ]);
    expect(sections[1].options.map((o) => o.label)).toEqual(['Ja', 'Nein']);
  });

  it('adds the type name to the titles when several types are selected', () => {
    const titles = attributeSections(testEntries, testTypes, new Set([1, 2])).map((s) => s.title);
    expect(titles).toEqual([
      'Farbe (Kartoffel)',
      'Kochtyp (Kartoffel)',
      'Notiz (Kartoffel)',
      'Farbe (Tomate)',
      'Veredelt (Tomate)',
    ]);
  });

  describe('with text, number and date columns', () => {
    const columns = [
      [30, 'Fruchtform', 'text'],
      [31, 'Höhe', 'number'],
      [32, 'Aussaatzeit', 'date'],
      [33, 'Leer', 'text'],
    ] as const;
    const types = [
      {
        id: 3,
        name: 'Paprika',
        entryCount: 3,
        attributes: columns.map(([id, name, fieldType]) => ({ id, name, fieldType, options: [] })),
      },
    ] as unknown as PlantType[];
    /** An entry with values for the first columns. */
    const entry = (id: number, ...values: string[]) =>
      ({
        id,
        plantType: { id: 3, name: 'Paprika' },
        attributes: values.map((value, i) => {
          const [attributeId, name, fieldType] = columns[i];
          return { attributeId, name, fieldType, value, optionId: null };
        }),
      }) as unknown as Summary;
    const entries = [
      entry(1, 'Flasche', '100', '2026-02-26'),
      entry(2, 'flasche', '12.5', '2025-11-03'),
      entry(3, 'Block', '20', '2026-02-26'),
    ];

    it('offers their used values formatted and in a sensible order', () => {
      const sections = attributeSections(entries, types, new Set([3]));
      // "Leer" has no values yet, so there is nothing to filter by.
      expect(sections.map((s) => s.title)).toEqual(['Fruchtform', 'Höhe', 'Aussaatzeit']);
      expect(sections.map((s) => s.options.map((o) => [o.label, o.count]))).toEqual([
        [
          ['Block', 1],
          ['Flasche', 2],
        ],
        [
          ['12,5', 1],
          ['20', 1],
          ['100', 1],
        ],
        [
          ['3. November 2025', 1],
          ['26. Februar 2026', 2],
        ],
      ]);
    });

    it('filters by them and keeps the filter', () => {
      let s = toggleType(emptySelection(), 3);
      s = toggleAttribute(s, 30, 3, 'flasche');
      expect(ids(entries.filter((e) => matchesSelection(e, s)))).toEqual([1, 2]);
      s = toggleAttribute(s, 32, 3, '2026-02-26');
      expect(ids(entries.filter((e) => matchesSelection(e, s)))).toEqual([1]);
      expect(pruneSelection(s, entries, types)).toEqual(s);
    });
  });

  it('filters months one by one', () => {
    const types = [
      {
        id: 3,
        name: 'Salat',
        attributes: [{ id: 40, name: 'Aussaat', fieldType: 'months', options: [] }],
      },
    ] as unknown as PlantType[];
    const entry = (id: number, name: string, value: string) =>
      ({
        id,
        name,
        number: '',
        plantType: { id: 3, name: 'Salat' },
        attributes: [
          { attributeId: 40, name: 'Aussaat', fieldType: 'months', value, optionId: null },
        ],
      }) as unknown as Summary;
    const entries = [entry(1, 'Sommer', '2,3,4'), entry(2, 'Winter', '1,2,11,12')];

    const [section] = attributeSections(entries, types, new Set([3]));
    expect(section.options.map((o) => [o.label, o.count])).toEqual([
      ['Januar', 1],
      ['Februar', 2],
      ['März', 1],
      ['April', 1],
      ['November', 1],
      ['Dezember', 1],
    ]);

    const found = (...months: string[]) => {
      let s = toggleType(emptySelection(), 3);
      for (const m of months) s = toggleAttribute(s, 40, 3, m);
      expect(pruneSelection(s, entries, types)).toEqual(s);
      return ids(entries.filter((e) => matchesSelection(e, s)));
    };
    expect(found('2')).toEqual([1, 2]);
    expect(found('3')).toEqual([1]);
    expect(found('3', '12')).toEqual([1, 2]);
    expect(searchText(entries[0])).toBe('Sommer Salat Februar März April');
  });

  it('combines types with OR', () => {
    let s = toggleType(emptySelection(), 1);
    expect(ids(testEntries.filter((e) => matchesSelection(e, s)))).toEqual([2, 1]);
    s = toggleType(s, 2);
    expect(ids(testEntries.filter((e) => matchesSelection(e, s)))).toEqual([3, 2, 4, 1]);
  });

  it('applies attribute filters only to entries of their own type', () => {
    let s = toggleType(toggleType(emptySelection(), 1), 2);
    s = toggleAttribute(s, 10, 1, '100'); // Tomate: Farbe Rot
    // Red tomatoes plus all potatoes.
    expect(ids(testEntries.filter((e) => matchesSelection(e, s)))).toEqual([3, 4, 1]);
  });

  it('combines values of one attribute with OR and attributes with AND', () => {
    let s = toggleType(emptySelection(), 1);
    s = toggleAttribute(s, 10, 1, '100');
    s = toggleAttribute(s, 10, 1, '101');
    expect(ids(testEntries.filter((e) => matchesSelection(e, s)))).toEqual([2, 1]);
    s = toggleAttribute(s, 11, 1, '0'); // Veredelt: Nein
    expect(ids(testEntries.filter((e) => matchesSelection(e, s)))).toEqual([2]);
  });

  it('drops attribute filters when their type is deselected', () => {
    let s = toggleType(emptySelection(), 1);
    s = toggleAttribute(s, 10, 1, '100');
    s = toggleType(s, 1);
    expect(hasSelection(s)).toBe(false);
    expect(s.attributes.size).toBe(0);
  });

  it('removes an attribute filter when its last value is deselected', () => {
    let s = toggleAttribute(toggleType(emptySelection(), 1), 10, 1, '100');
    s = toggleAttribute(s, 10, 1, '100');
    expect(s.attributes.has(10)).toBe(false);
  });

  it('labels the active filters for the chips', () => {
    let s = toggleType(emptySelection(), 1);
    s = toggleAttribute(s, 10, 1, '100');
    const sections = [
      typeSection(testEntries),
      ...attributeSections(testEntries, testTypes, s.types),
    ];
    expect(activeFilters(s, sections).map((f) => f.label)).toEqual(['Art: Tomate', 'Farbe: Rot']);
  });

  it('builds card and search texts', () => {
    expect(cardText(testEntries[0])).toBe('Kartoffel · Rot · festkochend');
    expect(searchText(testEntries[0])).toBe('Afra Kartoffel Rot festkochend lagert gut');
    // The optional number is searchable; cardText only contains type and select attributes.
    expect(cardText(testEntries[2])).toBe('Kartoffel');
    expect(searchText(testEntries[2])).toBe('Linda K-04 Kartoffel');
    // Ja/Nein values are left out of the search text.
    expect(searchText(testEntries[3])).toBe('Ochsenherz Tomate Rot');
  });

  it('drops kept filters whose type or value is no longer used', () => {
    let s = toggleType(emptySelection(), 1);
    s = toggleAttribute(s, 10, 1, '101'); // Gelb: still used
    s = toggleAttribute(s, 10, 1, '999'); // a value nobody uses anymore
    s = toggleType(s, 77); // a type without entries

    const pruned = pruneSelection(s, testEntries, testTypes);
    expect([...pruned.types]).toEqual([1]);
    expect([...pruned.attributes.get(10)!.keys]).toEqual(['101']);
  });
});
