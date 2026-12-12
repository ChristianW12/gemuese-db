import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { errorMessage } from '../../shared/errors';
import { formatNumber } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { EntryService, Summary } from '../entry.service';
import { EntryFilterSidebar, SidebarSection } from './entry-filter-sidebar/entry-filter-sidebar';
import {
  ActiveFilter,
  TYPE_SECTION,
  activeFilters,
  attributeSections,
  cardText,
  emptySelection,
  hasSelection,
  matchesSelection,
  searchText,
  selectedKeys,
  toggleAttribute,
  toggleType,
  typeSection,
} from './entry-filter';

/**
 * Overview of all entries as cards with cover image, a fuzzy search field and
 * a sidebar to filter by type and then by the columns of the chosen types.
 */
@Component({
  selector: 'app-entry-list',
  imports: [RouterLink, EntryFilterSidebar],
  templateUrl: './entry-list.html',
})
export class EntryList implements OnInit {
  private readonly entries = inject(EntryService);
  private readonly schema = inject(SchemaService);

  protected readonly all = signal<Summary[]>([]);
  protected readonly query = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  /** Selected types and attribute values. */
  protected readonly selection = signal(emptySelection());

  /** Whether the sidebar is shown on narrow windows. From lg upwards it is always visible. */
  protected readonly filtersOpen = signal(false);

  protected readonly cardText = cardText;

  /** "Art" first, then the filterable columns of the selected types. */
  private readonly sections = computed(() => [
    typeSection(this.all()),
    ...attributeSections(this.all(), this.schema.types(), this.selection().types),
  ]);

  /** Sections with their selected keys for the sidebar. */
  protected readonly sidebarSections = computed<SidebarSection[]>(() => {
    const selection = this.selection();
    return this.sections().map((s) => ({ ...s, selected: selectedKeys(selection, s) }));
  });

  protected readonly sidebarHint = computed(() =>
    this.selection().types.size === 0 ? 'Art wählen, um nach deren Eigenschaften zu filtern' : '',
  );

  protected readonly hasFilters = computed(() => hasSelection(this.selection()));

  /** Active filters in sidebar order, shown as removable chips. */
  protected readonly activeFilters = computed<ActiveFilter[]>(() =>
    activeFilters(this.selection(), this.sections()),
  );

  /**
   * Filters by type and attribute values first (cheap id checks), then runs
   * the fuzzy search over name, type and attribute values.
   */
  protected readonly filtered = computed(() => {
    const selection = this.selection();
    const base = this.hasFilters()
      ? this.all().filter((e) => matchesSelection(e, selection))
      : this.all();
    const query = this.query().trim();
    return query ? fuzzyFilter(base, query, searchText) : base;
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
      // The schema provides the column order and names for the filter sections.
      const [list] = await Promise.all([this.entries.list(), this.schema.load()]);
      this.all.set(list);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Toggles a value from the sidebar or a chip. */
  protected toggleFilter(sectionId: string, key: string): void {
    if (sectionId === TYPE_SECTION) {
      this.selection.update((s) => toggleType(s, Number(key)));
      return;
    }
    const section = this.sections().find((s) => s.id === sectionId);
    if (section?.attributeId === undefined || section.typeId === undefined) return;
    const { attributeId, typeId } = section;
    this.selection.update((s) => toggleAttribute(s, attributeId, typeId, key));
  }

  protected resetFilters(): void {
    this.selection.set(emptySelection());
  }
}
