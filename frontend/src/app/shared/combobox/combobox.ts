import { Component, computed, effect, input, model, output, signal } from '@angular/core';
import { fuzzyFilter, normalize } from '../fuzzy';

/** Anything with an id and a name, e.g. a variety, genus or color. */
export interface ComboboxItem {
  id: number;
  name: string;
}

/** Each combobox gets unique element IDs for labels and ARIA attributes. */
let nextId = 0;

/** Maximum number of suggestions shown at once. */
const MAX_OPTIONS = 8;

/**
 * Text field with fuzzy-filtered suggestions.
 * If nothing matches exactly, the last option offers to create the typed value
 * (unless allowCreate is false).
 * Keyboard: arrow keys move, Enter selects, Escape closes.
 */
@Component({
  selector: 'app-combobox',
  templateUrl: './combobox.html',
})
export class Combobox {
  readonly label = input.required<string>();
  readonly items = input.required<readonly ComboboxItem[]>();
  readonly placeholder = input('');
  /** False for a pure search field without "neu anlegen". */
  readonly allowCreate = input(true);

  /** Selected item, two-way bindable with [(value)]. */
  readonly value = model<ComboboxItem | null>(null);

  /** Emits the typed text when the user chooses "neu anlegen". The parent creates it and sets value. */
  readonly create = output<string>();

  protected readonly id = `combobox-${nextId++}`;
  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly activeIndex = signal(0);

  /** Suggestions for the current text. */
  protected readonly options = computed(() =>
    fuzzyFilter(this.items(), this.query(), (it) => it.name).slice(0, MAX_OPTIONS),
  );

  /** Offer "neu anlegen" when text is typed and no item has exactly that name. */
  protected readonly canCreate = computed(() => {
    const q = normalize(this.query());
    return this.allowCreate() && q !== '' && !this.items().some((it) => normalize(it.name) === q);
  });

  /** Options plus the optional create entry, used for keyboard navigation. */
  protected readonly optionCount = computed(
    () => this.options().length + (this.canCreate() ? 1 : 0),
  );

  constructor() {
    // Show the selected name in the text field whenever the value changes from outside.
    effect(() => this.query.set(this.value()?.name ?? ''));
  }

  protected onFocus(field: HTMLInputElement): void {
    this.activeIndex.set(0);
    this.open.set(true);
    // In a pure search field typing replaces the current selection.
    if (!this.allowCreate()) field.select();
  }

  protected onInput(text: string): void {
    this.query.set(text);
    this.activeIndex.set(0);
    this.open.set(true);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.optionCount();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.open.set(true);
        this.activeIndex.set(count ? (this.activeIndex() + 1) % count : 0);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.open.set(true);
        this.activeIndex.set(count ? (this.activeIndex() - 1 + count) % count : 0);
        break;
      case 'Enter':
        if (this.open()) {
          event.preventDefault(); // do not submit the surrounding form
          if (count > 0) this.choose(this.activeIndex());
        }
        break;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.close();
        }
        break;
    }
  }

  /** Selects the option at index; the index after the last option is "neu anlegen". */
  protected choose(index: number): void {
    const option = this.options()[index];
    if (option) {
      this.select(option);
    } else if (this.canCreate()) {
      this.create.emit(this.query().trim());
      this.open.set(false);
    }
  }

  protected clear(): void {
    this.value.set(null);
    this.query.set('');
    this.activeIndex.set(0);
  }

  /**
   * When the field loses focus: accept an exact match, clear on empty text,
   * otherwise restore the previous selection so no half-typed text stays behind.
   */
  protected onBlur(): void {
    const q = normalize(this.query());
    if (q === '') {
      this.value.set(null);
    } else if (normalize(this.value()?.name ?? '') !== q) {
      // Skipped for the selected name, because several items may share it.
      const exact = this.items().find((it) => normalize(it.name) === q);
      if (exact) {
        this.value.set(exact);
      }
    }
    this.close();
  }

  protected optionId(index: number): string {
    return `${this.id}-option-${index}`;
  }

  private select(item: ComboboxItem): void {
    this.value.set(item);
    this.query.set(item.name);
    // The new text changes the suggestions, so the old position may not exist anymore.
    this.activeIndex.set(0);
    this.open.set(false);
  }

  private close(): void {
    this.activeIndex.set(0);
    this.open.set(false);
    this.query.set(this.value()?.name ?? '');
  }
}
