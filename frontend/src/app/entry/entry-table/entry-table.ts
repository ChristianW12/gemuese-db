import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlantType, SchemaService } from '../../schema/schema.service';
import { AvailabilityIcon } from '../../shared/availability-icon/availability-icon';
import { delayedLoading } from '../../shared/delayed-loading';
import { errorMessage } from '../../shared/errors';
import { formatAttributeValue } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { EntryService, Row } from '../entry.service';
import { EntryTableState } from './entry-table-state';

/** An entry with its attribute values as display text, keyed by attribute id. */
interface DisplayRow extends Row {
  cells: Record<number, string>;
}

/** One table of the page. rows is undefined until they are loaded. */
interface TypeTable {
  type: PlantType;
  collapsed: boolean;
  rows: DisplayRow[] | undefined;
}

function toDisplayRow(row: Row): DisplayRow {
  const cells: Record<number, string> = {};
  for (const a of row.attributes ?? []) {
    cells[a.attributeId] = formatAttributeValue(String(a.fieldType), a.value);
  }
  return { ...row, cells };
}

/**
 * "Tabelle": all entries of the chosen types, one collapsible table per type.
 * Editing happens on its own page (EntryTableEdit), which shows a single type.
 */
@Component({
  selector: 'app-entry-table',
  imports: [RouterLink, AvailabilityIcon],
  templateUrl: './entry-table.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'pickerOpen.set(false)',
  },
})
export class EntryTable implements OnInit {
  private readonly entries = inject(EntryService);
  private readonly schema = inject(SchemaService);
  /** Shown and collapsed types survive leaving the page, see EntryTableState. */
  private readonly state = inject(EntryTableState);

  protected readonly types = this.schema.types;
  protected readonly shown = this.state.shown;
  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly error = signal('');

  /** Loaded rows by type id. */
  private readonly rows = signal<ReadonlyMap<number, DisplayRow[]>>(new Map());

  /** The chosen types in alphabetical order, like everywhere else in the app. */
  protected readonly tables = computed<TypeTable[]>(() =>
    this.types()
      .filter((t) => this.shown().has(t.id))
      .map((type) => ({
        type,
        collapsed: this.state.collapsed().has(type.id),
        rows: this.rows().get(type.id),
      })),
  );

  // Panel to choose the types
  private readonly picker = viewChild<ElementRef<HTMLElement>>('picker');
  protected readonly pickerOpen = signal(false);
  protected readonly pickerQuery = signal('');
  protected readonly pickerTypes = computed(() => {
    const query = this.pickerQuery().trim();
    return query ? fuzzyFilter(this.types(), query, (t) => t.name) : this.types();
  });

  async ngOnInit(): Promise<void> {
    try {
      await this.schema.load();
      // Kept types may have been deleted in the meantime.
      const known = new Set(this.types().map((t) => t.id));
      this.state.setShown([...this.shown()].filter((id) => known.has(id)));
      await this.loadRows([...this.shown()]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected togglePicker(): void {
    this.pickerQuery.set('');
    this.pickerOpen.update((open) => !open);
  }

  /** Closes the panel on a click outside. composedPath() still contains
   *  elements that were removed from the page by the click itself. */
  protected onDocumentClick(event: MouseEvent): void {
    const picker = this.picker()?.nativeElement;
    if (this.pickerOpen() && picker && !event.composedPath().includes(picker)) {
      this.pickerOpen.set(false);
    }
  }

  protected async toggleType(typeId: number): Promise<void> {
    this.state.toggleShown(typeId);
    await this.loadMissing();
  }

  protected async showAll(): Promise<void> {
    this.state.setShown(this.types().map((t) => t.id));
    await this.loadMissing();
  }

  protected hideAll(): void {
    this.state.setShown([]);
  }

  protected toggleCollapsed(typeId: number): void {
    this.state.toggleCollapsed(typeId);
  }

  /** Loads the rows of shown types that are not loaded yet. */
  private async loadMissing(): Promise<void> {
    this.error.set('');
    try {
      await this.loadRows([...this.shown()].filter((id) => !this.rows().has(id)));
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  private async loadRows(typeIds: number[]): Promise<void> {
    const loaded = await Promise.all(
      typeIds.map(
        async (id) => [id, (await this.entries.listByType(id)).map(toDisplayRow)] as const,
      ),
    );
    this.rows.update((rows) => new Map([...rows, ...loaded]));
  }
}
