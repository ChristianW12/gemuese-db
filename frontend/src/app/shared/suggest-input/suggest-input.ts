import { Component, computed, input, model, output, signal } from '@angular/core';
import { fuzzyFilter } from '../fuzzy';

/** A known text offered below the field. */
export interface Suggestion {
  name: string;
  /** Extra information shown in gray, e.g. where the name is already used. */
  hint?: string;
}

/** Each field gets a unique list ID for the ARIA attributes. */
let nextId = 0;

/** Maximum number of suggestions shown at once. */
const MAX_OPTIONS = 8;

/**
 * Free text field with fuzzy-filtered suggestions. Unlike the combobox, any text
 * is valid and stays in the field; the suggestions are only a shortcut.
 * Keyboard: arrow keys move, Enter takes the marked suggestion, Escape closes.
 * Without a marked suggestion Enter submits the surrounding form.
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

  /** Current text, two-way bindable with [(value)]. */
  readonly value = model('');

  /** Emits the suggestion the user has chosen, after value was updated. */
  readonly picked = output<Suggestion>();

  protected readonly listId = `suggest-input-${nextId++}-list`;
  protected readonly open = signal(false);
  /** Marked suggestion; -1 = none, so Enter keeps the typed text. */
  protected readonly activeIndex = signal(-1);

  protected readonly options = computed(() =>
    fuzzyFilter(this.suggestions(), this.value(), (s) => s.name).slice(0, MAX_OPTIONS),
  );

  protected show(): void {
    this.activeIndex.set(-1);
    this.open.set(true);
  }

  protected close(): void {
    this.activeIndex.set(-1);
    this.open.set(false);
  }

  protected onInput(text: string): void {
    this.value.set(text);
    this.show();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const count = this.options().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.open.set(true);
        if (count) this.activeIndex.set((this.activeIndex() + 1) % count);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.open.set(true);
        if (count)
          this.activeIndex.set(this.activeIndex() <= 0 ? count - 1 : this.activeIndex() - 1);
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
}
