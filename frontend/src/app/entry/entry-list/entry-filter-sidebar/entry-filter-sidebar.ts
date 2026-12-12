import { Component, input, output, signal } from '@angular/core';
import { fuzzyFilter } from '../../../shared/fuzzy';
import {
  FILTER_KEYS,
  FILTER_LABELS,
  FilterKey,
  FilterOption,
  FilterSelection,
} from '../entry-filter';

/** Sections with more options than this get a small search field. */
const SEARCH_THRESHOLD = 10;

/**
 * Sidebar with one collapsible section per lookup field (Sorte, Gattung, Farbe).
 * Clicking a value toggles it; the parent owns the selection.
 */
@Component({
  selector: 'app-entry-filter-sidebar',
  templateUrl: './entry-filter-sidebar.html',
})
export class EntryFilterSidebar {
  readonly options = input.required<Record<FilterKey, FilterOption[]>>();
  readonly selection = input.required<FilterSelection>();

  /** Emits the field and id of the value that was clicked. */
  readonly toggle = output<{ key: FilterKey; id: number }>();

  protected readonly keys = FILTER_KEYS;
  protected readonly labels = FILTER_LABELS;
  protected readonly searchThreshold = SEARCH_THRESHOLD;

  /** Sections the user has collapsed. All sections start expanded. */
  protected readonly collapsed = signal<ReadonlySet<FilterKey>>(new Set());

  /** Search text per section for long option lists. */
  protected readonly search = signal<Record<FilterKey, string>>({
    variety: '',
    genus: '',
    color: '',
  });

  protected toggleSection(key: FilterKey): void {
    const next = new Set(this.collapsed());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.collapsed.set(next);
  }

  protected setSearch(key: FilterKey, value: string): void {
    this.search.update((s) => ({ ...s, [key]: value }));
  }

  /** Options of a section, narrowed by its search text. */
  protected visibleOptions(key: FilterKey): FilterOption[] {
    const query = this.search()[key].trim();
    const all = this.options()[key];
    return query ? fuzzyFilter(all, query, (o) => o.name) : all;
  }
}
