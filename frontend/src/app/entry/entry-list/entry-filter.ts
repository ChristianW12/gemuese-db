import type { Summary } from '../entry.service';

/** The lookup fields an entry list can be filtered by. */
export type FilterKey = 'variety' | 'genus' | 'color';

export const FILTER_KEYS: readonly FilterKey[] = ['variety', 'genus', 'color'];

export const FILTER_LABELS: Record<FilterKey, string> = {
  variety: 'Sorte',
  genus: 'Gattung',
  color: 'Farbe',
};

/** Selected lookup ids per field. An empty set means "no filter" for that field. */
export type FilterSelection = Record<FilterKey, ReadonlySet<number>>;

/** A value that can be selected in the filter sidebar, with the number of entries using it. */
export interface FilterOption {
  id: number;
  name: string;
  count: number;
}

/** A single active filter, used for the chips above the card grid. */
export interface ActiveFilter {
  key: FilterKey;
  id: number;
  name: string;
}

export function emptySelection(): FilterSelection {
  return { variety: new Set(), genus: new Set(), color: new Set() };
}

/** True when at least one value is selected in any field. */
export function hasSelection(selection: FilterSelection): boolean {
  return FILTER_KEYS.some((key) => selection[key].size > 0);
}

/** Collects all values of a field that are used by the entries, sorted alphabetically. */
export function filterOptions(entries: readonly Summary[], key: FilterKey): FilterOption[] {
  const byId = new Map<number, FilterOption>();
  for (const entry of entries) {
    const item = entry[key];
    if (!item) continue;
    const option = byId.get(item.id);
    if (option) option.count++;
    else byId.set(item.id, { id: item.id, name: item.name, count: 1 });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/**
 * Checks an entry against the selection: values within a field are combined
 * with OR, the fields themselves with AND.
 */
export function matchesSelection(entry: Summary, selection: FilterSelection): boolean {
  return FILTER_KEYS.every((key) => {
    const ids = selection[key];
    if (ids.size === 0) return true;
    const item = entry[key];
    return !!item && ids.has(item.id);
  });
}

/** Returns a new selection with the id added to or removed from the field. */
export function toggleSelection(
  selection: FilterSelection,
  key: FilterKey,
  id: number,
): FilterSelection {
  const ids = new Set(selection[key]);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  return { ...selection, [key]: ids };
}
