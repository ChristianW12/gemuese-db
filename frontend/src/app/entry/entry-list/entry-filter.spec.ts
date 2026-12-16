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
    // Text columns are not filterable.
    expect(titles).toEqual([
      'Farbe (Kartoffel)',
      'Kochtyp (Kartoffel)',
      'Farbe (Tomate)',
      'Veredelt (Tomate)',
    ]);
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
