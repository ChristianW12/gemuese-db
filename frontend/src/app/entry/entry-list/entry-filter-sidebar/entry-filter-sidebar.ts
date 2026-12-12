import { Component, input, output, signal } from '@angular/core';
import { fuzzyFilter } from '../../../shared/fuzzy';
import { FilterOption, FilterSection } from '../entry-filter';

/** Sections with more options than this get a small search field. */
const SEARCH_THRESHOLD = 10;

/** A section together with the keys selected in it. */
export interface SidebarSection extends FilterSection {
  selected: ReadonlySet<string>;
}

/**
 * Sidebar with one collapsible section per filter: first "Art", then the
 * filterable columns of the selected types. Clicking a value toggles it;
 * the parent owns the selection.
 */
@Component({
  selector: 'app-entry-filter-sidebar',
  templateUrl: './entry-filter-sidebar.html',
})
export class EntryFilterSidebar {
  readonly sections = input.required<SidebarSection[]>();
  /** Shown below the first section, e.g. a hint to choose a type first. */
  readonly hint = input('');

  /** Emits the section and key of the value that was clicked. */
  readonly toggle = output<{ sectionId: string; key: string }>();

  protected readonly searchThreshold = SEARCH_THRESHOLD;

  /** Sections the user has collapsed. All sections start expanded. */
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());

  /** Search text per section for long option lists. */
  protected readonly search = signal<Record<string, string>>({});

  protected toggleSection(id: string): void {
    const next = new Set(this.collapsed());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.collapsed.set(next);
  }

  protected setSearch(id: string, value: string): void {
    this.search.update((s) => ({ ...s, [id]: value }));
  }

  /** Options of a section, narrowed by its search text. */
  protected visibleOptions(section: FilterSection): FilterOption[] {
    const query = (this.search()[section.id] ?? '').trim();
    return query ? fuzzyFilter(section.options, query, (o) => o.label) : section.options;
  }
}
