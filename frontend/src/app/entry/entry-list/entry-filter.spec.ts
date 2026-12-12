import type { Summary } from '../entry.service';
import {
  emptySelection,
  filterOptions,
  hasSelection,
  matchesSelection,
  toggleSelection,
} from './entry-filter';

const tomato = { id: 1, name: 'Tomate' };
const apple = { id: 2, name: 'Apfel' };
const red = { id: 10, name: 'Rot' };
const yellow = { id: 11, name: 'Gelb' };

function summary(id: number, variety: Summary['variety'], color: Summary['color']): Summary {
  return {
    id,
    name: `Eintrag ${id}`,
    variety,
    genus: null,
    color,
    coverUrl: '',
    imageCount: 0,
    updatedAt: '',
  };
}

describe('entry-filter', () => {
  const entries = [
    summary(1, tomato, red),
    summary(2, tomato, yellow),
    summary(3, apple, red),
    summary(4, null, null),
  ];

  it('collects used values with counts, sorted by name', () => {
    expect(filterOptions(entries, 'variety')).toEqual([
      { id: 2, name: 'Apfel', count: 1 },
      { id: 1, name: 'Tomate', count: 2 },
    ]);
    expect(filterOptions(entries, 'genus')).toEqual([]);
  });

  it('adds and removes values', () => {
    let s = toggleSelection(emptySelection(), 'color', red.id);
    expect(hasSelection(s)).toBe(true);
    expect(s.color.has(red.id)).toBe(true);
    s = toggleSelection(s, 'color', red.id);
    expect(hasSelection(s)).toBe(false);
  });

  it('does not mutate the previous selection', () => {
    const before = emptySelection();
    toggleSelection(before, 'color', red.id);
    expect(before.color.size).toBe(0);
  });

  it('matches everything without a selection', () => {
    expect(entries.filter((e) => matchesSelection(e, emptySelection()))).toHaveLength(4);
  });

  it('combines values of the same field with OR', () => {
    let s = toggleSelection(emptySelection(), 'color', red.id);
    s = toggleSelection(s, 'color', yellow.id);
    expect(entries.filter((e) => matchesSelection(e, s)).map((e) => e.id)).toEqual([1, 2, 3]);
  });

  it('combines different fields with AND', () => {
    let s = toggleSelection(emptySelection(), 'variety', tomato.id);
    s = toggleSelection(s, 'color', red.id);
    expect(entries.filter((e) => matchesSelection(e, s)).map((e) => e.id)).toEqual([1]);
  });

  it('excludes entries without a value when the field is filtered', () => {
    const s = toggleSelection(emptySelection(), 'variety', apple.id);
    expect(matchesSelection(entries[3], s)).toBe(false);
  });
});
