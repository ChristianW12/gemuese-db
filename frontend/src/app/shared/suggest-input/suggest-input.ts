import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { fuzzyFilter } from '../fuzzy';

/** A known text offered below the field. */
export interface Suggestion {
  name: string;
  /** Extra information shown in gray, e.g. where the name is already used. */
  hint?: string;
}

/** Each field gets a unique list ID for the ARIA attributes. */
let nextId = 0;

/** Maximum number of suggestions shown at once. Lists of table cells show all. */
const MAX_OPTIONS = 8;

/** Size limits of the list of a table cell and its distance to the window edge. */
const LIST_HEIGHT_PX = 256;
const LIST_WIDTH_PX = 384;
const MARGIN_PX = 8;

/** Where the list of a table cell is, in pixels from the edges of the window. */
interface ListPosition {
  top: number | null;
  bottom: number | null;
  left: number | null;
  right: number | null;
  minWidth: number;
  maxHeight: number;
}

/**
 * Free text field with fuzzy-filtered suggestions. Unlike the combobox, any text
 * is valid and stays in the field; the suggestions are only a shortcut.
 * Keyboard: arrow keys move, Enter takes the marked suggestion, Escape closes.
 * Without a marked suggestion Enter submits the surrounding form.
 *
 * With cellClass it works as a table cell: the list lies above everything, so a
 * scrolling table does not cut it off, and it shows all suggestions until
 * something is typed.
 */
@Component({
  selector: 'app-suggest-input',
  templateUrl: './suggest-input.html',
})
export class SuggestInput {
  readonly suggestions = input.required<readonly Suggestion[]>();
  /** ID of the text field, for a <label> of the parent. */
  readonly inputId = input<string | null>(null);
  /** Accessible name when there is no visible label. */
  readonly ariaLabel = input<string | null>(null);
  readonly placeholder = input('');
  readonly maxLength = input<number | null>(null);
  readonly inputMode = input<string | null>(null);
  /** Padding classes, so the field fits the size of its form. */
  readonly padding = input('px-3 py-2');
  /** Classes of the field inside a table cell, instead of the look in forms. */
  readonly cellClass = input<string | null>(null);
  readonly invalid = input(false);
  /** Says below the suggestions that an unknown text will become a new value. */
  readonly announceNew = input(false);

  /** Current text, two-way bindable with [(value)]. */
  readonly value = model('');

  /** Emits the suggestion the user has chosen, after value was updated. */
  readonly picked = output<Suggestion>();

  protected readonly listId = `suggest-input-${nextId++}-list`;
  protected readonly open = signal(false);
  /** Marked suggestion; -1 = none, so Enter keeps the typed text. */
  protected readonly activeIndex = signal(-1);
  /** Whether something was typed since the list was opened. */
  private readonly typed = signal(false);

  protected readonly options = computed(() => {
    const cell = this.cellClass() !== null;
    const query = cell && !this.typed() ? '' : this.value();
    const found = fuzzyFilter(this.suggestions(), query, (s) => s.name);
    return cell ? found : found.slice(0, MAX_OPTIONS);
  });

  /** The typed text when it will become a new value, otherwise "". */
  protected readonly newValue = computed(() => {
    if (!this.announceNew()) return '';
    const text = this.value().trim();
    const key = text.toLowerCase();
    return this.suggestions().some((s) => s.name.trim().toLowerCase() === key) ? '' : text;
  });

  protected readonly listVisible = computed(
    () => this.open() && (this.options().length > 0 || this.newValue() !== ''),
  );

  /** Only set for table cells; the list in forms is placed by CSS. */
  protected readonly position = signal<ListPosition | null>(null);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopFollowing());
  }

  protected show(): void {
    this.activeIndex.set(-1);
    this.openList();
  }

  protected close(): void {
    this.activeIndex.set(-1);
    this.open.set(false);
    this.typed.set(false);
    this.stopFollowing();
  }

  protected onInput(text: string): void {
    this.value.set(text);
    this.typed.set(true);
    this.show();
  }

  /** Reopens the list of a table cell, e.g. after Escape or a choice. */
  protected onClick(): void {
    if (this.cellClass() !== null && !this.open()) this.show();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.openList();
        if (count) this.mark((this.activeIndex() + 1) % count);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.openList();
        if (count) this.mark(this.activeIndex() <= 0 ? count - 1 : this.activeIndex() - 1);
        break;
      case 'Enter': {
        const option = this.open() ? this.options()[this.activeIndex()] : undefined;
        if (option) {
          event.preventDefault(); // do not submit the surrounding form
          this.choose(option);
        } else {
          this.close();
        }
        break;
      }
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.close();
        }
        break;
    }
  }

  protected choose(option: Suggestion): void {
    this.value.set(option.name);
    this.close();
    this.picked.emit(option);
  }

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  /** Marks a suggestion by keyboard. The long lists of table cells scroll to it. */
  private mark(index: number): void {
    this.activeIndex.set(index);
    if (this.cellClass() === null) return;
    document.getElementById(this.optionId(index))?.scrollIntoView({ block: 'nearest' });
  }

  private openList(): void {
    if (this.cellClass() !== null && !this.open()) {
      this.place();
      // The list does not move with the table by itself. The capture phase is
      // needed because scroll events do not bubble.
      document.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
      window.addEventListener('resize', this.place);
    }
    this.open.set(true);
  }

  private stopFollowing(): void {
    document.removeEventListener('scroll', this.onScroll, { capture: true });
    window.removeEventListener('resize', this.place);
  }

  /** Puts the list below the field, or above it when there is more space. */
  private readonly place = (): void => {
    const box = this.field().nativeElement.getBoundingClientRect();
    const below = window.innerHeight - box.bottom - MARGIN_PX;
    const above = box.top - MARGIN_PX;
    const up = below < LIST_HEIGHT_PX && above > below;
    const alignRight = box.left + LIST_WIDTH_PX > window.innerWidth - MARGIN_PX;
    this.position.set({
      top: up ? null : box.bottom + 2,
      bottom: up ? window.innerHeight - box.top + 2 : null,
      left: alignRight ? null : box.left,
      right: alignRight ? window.innerWidth - box.right : null,
      minWidth: box.width,
      maxHeight: Math.min(LIST_HEIGHT_PX, up ? above : below),
    });
  };

  /** Follows the field while the table scrolls and closes when it is out of view. */
  private readonly onScroll = (event: Event): void => {
    const field = this.field().nativeElement;
    const scrolled = event.target;
    if (scrolled instanceof Element) {
      if (!scrolled.contains(field)) return; // e.g. the list itself
      const view = scrolled.getBoundingClientRect();
      const box = field.getBoundingClientRect();
      const visible =
        box.bottom > view.top &&
        box.top < view.bottom &&
        box.right > view.left &&
        box.left < view.right;
      if (!visible) {
        this.close();
        return;
      }
    }
    this.place();
  };
}
