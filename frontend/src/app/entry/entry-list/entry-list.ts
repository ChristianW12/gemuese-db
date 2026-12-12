import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../shared/errors';
import { formatNumber, joinNames } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { EntryService, Summary } from '../entry.service';
import { EntryFilterSidebar } from './entry-filter-sidebar/entry-filter-sidebar';
import {
  ActiveFilter,
  FILTER_KEYS,
  FILTER_LABELS,
  FilterKey,
  FilterOption,
  emptySelection,
  filterOptions,
  hasSelection,
  matchesSelection,
  toggleSelection,
} from './entry-filter';

/**
 * Overview of all entries as cards with cover image, a fuzzy search field
 * and a sidebar to filter by variety, genus and color.
 */
@Component({
  selector: 'app-entry-list',
  imports: [RouterLink, EntryFilterSidebar],
  templateUrl: './entry-list.html',
})
export class EntryList implements OnInit {
  private readonly entries = inject(EntryService);

  protected readonly all = signal<Summary[]>([]);
  protected readonly query = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  /** Selected variety, genus and color ids. */
  protected readonly selection = signal(emptySelection());

  /** Whether the sidebar is shown on narrow windows. From lg upwards it is always visible. */
  protected readonly filtersOpen = signal(false);

  protected readonly joinNames = joinNames;
  protected readonly formatNumber = formatNumber;
  protected readonly labels = FILTER_LABELS;

  /** Values in use per field, with entry counts, for the sidebar. */
  protected readonly options = computed(() => {
    const all = this.all();
    return {
      variety: filterOptions(all, 'variety'),
      genus: filterOptions(all, 'genus'),
      color: filterOptions(all, 'color'),
    } satisfies Record<FilterKey, FilterOption[]>;
  });

  protected readonly hasFilters = computed(() => hasSelection(this.selection()));

  /** Active filters in sidebar order, shown as removable chips. */
  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const selection = this.selection();
    const options = this.options();
    return FILTER_KEYS.flatMap((key) =>
      options[key]
        .filter((o) => selection[key].has(o.id))
        .map((o) => ({ key, id: o.id, name: o.name })),
    );
  });

  /**
   * Filters by the selected lookup values first (cheap id checks),
   * then runs the fuzzy search over name, variety, genus and color.
   */
  protected readonly filtered = computed(() => {
    const selection = this.selection();
    const base = this.hasFilters()
      ? this.all().filter((e) => matchesSelection(e, selection))
      : this.all();
    const query = this.query().trim();
    return query
      ? fuzzyFilter(base, query, (e) => `${e.name} ${joinNames(e.variety, e.genus, e.color)}`)
      : base;
  });

  /** "1.115" without search or filters, otherwise "42 von 1.115". */
  protected readonly countLabel = computed(() => {
    const total = formatNumber(this.all().length);
    return this.hasFilters() || this.query().trim()
      ? `${formatNumber(this.filtered().length)} von ${total}`
      : total;
  });

  async ngOnInit(): Promise<void> {
    try {
      this.all.set(await this.entries.list());
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleFilter(key: FilterKey, id: number): void {
    this.selection.update((s) => toggleSelection(s, key, id));
  }

  protected resetFilters(): void {
    this.selection.set(emptySelection());
  }
}
