import { damerauLevenshtein, fuzzyFilter, fuzzyScore, normalize } from './fuzzy';

describe('fuzzy', () => {
  it('ignores case and accents', () => {
    expect(normalize('  Äpfel ')).toBe('apfel');
    expect(normalize('Straße')).toBe('strasse');
  });

  it('finds characters in order', () => {
    expect(fuzzyScore('tmt', 'Tomate')).not.toBeNull();
    expect(fuzzyScore('tomte', 'Tomate')).not.toBeNull();
  });

  it('tolerates a swapped pair of letters', () => {
    expect(damerauLevenshtein('tmoate', 'tomate')).toBe(1);
    expect(fuzzyScore('tmoate', 'Tomate')).not.toBeNull();
  });

  it('rejects unrelated text', () => {
    expect(fuzzyScore('gurke', 'Tomate')).toBeNull();
  });

  it('ranks exact and prefix matches first', () => {
    // Substring matches rank by position: "Karotte" (index 2) before "Dunkelrot" (index 6).
    const items = ['Rotkohl', 'Dunkelrot', 'Rot', 'Karotte'];
    expect(fuzzyFilter(items, 'rot', (s) => s)).toEqual(['Rot', 'Rotkohl', 'Karotte', 'Dunkelrot']);
  });

  it('returns everything for an empty query', () => {
    expect(fuzzyFilter(['b', 'a'], '', (s) => s)).toEqual(['a', 'b']);
  });
});
