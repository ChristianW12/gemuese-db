import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { AvailabilityIcon } from '../../shared/availability-icon/availability-icon';
import { delayedLoading } from '../../shared/delayed-loading';
import { errorMessage } from '../../shared/errors';
import { formatNumber } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import { PopupMenu, PopupMenuItem } from '../../shared/popup-menu/popup-menu';
import { StepSlider } from '../../shared/step-slider/step-slider';
import { EntryService, Summary } from '../entry.service';
import { ActiveFilterChips } from './active-filter-chips/active-filter-chips';
import {
  AVAILABILITY_STEPS,
  ActiveFilter,
  TYPE_SECTION,
  activeFilters,
  attributeSections,
  cardText,
  emptySelection,
  hasSelection,
  matchesAvailability,
  matchesSelection,
  pruneSelection,
  searchText,
  selectedKeys,
  toggleAttribute,
  toggleType,
  typeSection,
} from './entry-filter';
import { EntryFilterSidebar, SidebarSection } from './entry-filter-sidebar/entry-filter-sidebar';
import { EntryListState } from './entry-list-state';

/**
 * Overview of all entries as cards with cover image, a fuzzy search field, an
 * availability slider and a docked sidebar to filter by type and then by the
 * columns of the chosen types.
 */
@Component({
  selector: 'app-entry-list',
  imports: [
    RouterLink,
    EntryFilterSidebar,
    AvailabilityIcon,
    StepSlider,
    ActiveFilterChips,
    PopupMenu,
  ],
  templateUrl: './entry-list.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class EntryList implements OnInit {
  private readonly entries = inject(EntryService);
  private readonly schema = inject(SchemaService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** Search, filters and scroll position survive leaving the page, see EntryListState. */
  private readonly state = inject(EntryListState);

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly cardsPane = viewChild<ElementRef<HTMLElement>>('cardsPane');
  private readonly popupMenu = viewChild(PopupMenu);

  protected readonly all = signal<Summary[]>([]);
  protected readonly query = this.state.query;
  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly error = signal('');

  /** Entry whose context menu is currently open. */
  private readonly menuEntry = signal<Summary | null>(null);
  protected readonly cardMenuItems = computed<PopupMenuItem[]>(() => {
    const e = this.menuEntry();
    if (!e) return [];
    return [
      { label: 'Öffnen', action: () => void this.router.navigate(['/eintraege', e.id]) },
      {
        label: 'Bearbeiten',
        action: () => void this.router.navigate(['/eintraege', e.id, 'bearbeiten']),
      },
      {
        label: 'Etikett drucken',
        action: () =>
          void this.router.navigate(['/etiketten/drucken'], { queryParams: { eintrag: e.id } }),
      },
    ];
  });

  /** Selected types and attribute values. */
  protected readonly selection = this.state.selection;

  /** Whether the sidebar is shown on narrow windows. From lg upwards it is always visible. */
  protected readonly filtersOpen = signal(false);

  protected readonly cardText = cardText;

  /** Position of the availability slider: unavailable, available or all (default). */
  protected readonly availabilitySteps = AVAILABILITY_STEPS;
  protected readonly availability = this.state.availability;
  protected readonly availabilityIndex = computed(() =>
    AVAILABILITY_STEPS.findIndex((s) => s.value === this.availability()),
  );

  /** "Art" first, then the columns of the selected types. */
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

  /** Any filter besides the search: sidebar selection or availability slider. */
  protected readonly anyFilter = computed(() => this.hasFilters() || this.availability() !== 'all');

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
    const availability = this.availability();
    const base = this.anyFilter()
      ? this.all().filter(
          (e) => matchesAvailability(e, availability) && matchesSelection(e, selection),
        )
      : this.all();
    const query = this.query().trim();
    return query ? fuzzyFilter(base, query, searchText) : base;
  });

  /** "1.115" without search or filters, otherwise "42 von 1.115". */
  protected readonly countLabel = computed(() => {
    const total = formatNumber(this.all().length);
    return this.anyFilter() || this.query().trim()
      ? `${formatNumber(this.filtered().length)} von ${total}`
      : total;
  });

  async ngOnInit(): Promise<void> {
    try {
      // The schema provides the column order and names for the filter sections.
      const [list] = await Promise.all([this.entries.list(), this.schema.load()]);
      this.all.set(list);
      // Kept filters may point to types or values that no longer exist.
      this.selection.update((s) => pruneSelection(s, list, this.schema.types()));
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }

    const savedScroll = this.state.scrollTop();
    // The page may have been left while the list was loading.
    if (savedScroll > 0 && !this.destroyRef.destroyed) {
      afterNextRender(
        () => {
          const pane = this.cardsPane()?.nativeElement;
          if (pane) pane.scrollTop = savedScroll;
        },
        { injector: this.injector },
      );
    }
  }

  /** Ctrl+F / Ctrl+K focuses and selects the search field. */
  protected onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (!mod || event.altKey || (key !== 'f' && key !== 'k')) return;
    const input = this.searchInput()?.nativeElement;
    if (!input) return;
    event.preventDefault();
    input.focus();
    input.select();
  }

  /** Escape clears a non-empty search query, or blurs the field when already empty. */
  protected onSearchKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (this.query()) {
      this.query.set('');
      this.resetScroll();
    } else {
      this.searchInput()?.nativeElement.blur();
    }
  }

  protected setQuery(value: string): void {
    this.query.set(value);
    this.resetScroll();
  }

  protected clearSearch(): void {
    this.query.set('');
    this.resetScroll();
    this.searchInput()?.nativeElement.focus();
  }

  protected onCardsScroll(event: Event): void {
    this.state.scrollTop.set((event.target as HTMLElement).scrollTop);
  }

  protected openCardMenu(event: MouseEvent, entry: Summary): void {
    event.preventDefault();
    event.stopPropagation();
    this.menuEntry.set(entry);
    this.popupMenu()?.open(event.clientX, event.clientY);
  }

  /** Toggles a value from the sidebar or a chip. */
  protected toggleFilter(sectionId: string, key: string): void {
    if (sectionId === TYPE_SECTION) {
      this.selection.update((s) => toggleType(s, Number(key)));
      this.resetScroll();
      return;
    }
    const section = this.sections().find((s) => s.id === sectionId);
    if (section?.attributeId === undefined || section.typeId === undefined) return;
    const { attributeId, typeId } = section;
    this.selection.update((s) => toggleAttribute(s, attributeId, typeId, key));
    this.resetScroll();
  }

  /** Sets the availability from the slider position (0, 1 or 2). */
  protected setAvailability(index: number): void {
    this.availability.set(AVAILABILITY_STEPS[index]?.value ?? 'all');
    this.resetScroll();
  }

  protected resetFilters(): void {
    this.selection.set(emptySelection());
    this.availability.set('all');
    this.resetScroll();
  }

  private resetScroll(): void {
    this.state.scrollTop.set(0);
    const pane = this.cardsPane()?.nativeElement;
    if (pane) pane.scrollTop = 0;
  }
}
