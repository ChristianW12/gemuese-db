import { Component, computed, input, model } from '@angular/core';
import { formatMonths, MONTH_NAMES, parseMonths, toggleMonth } from '../months';

/**
 * Twelve checkboxes from January to December. Any combination is possible, so
 * ranges across the turn of the year and gaps need no special handling.
 */
@Component({
  selector: 'app-month-picker',
  template: `
    <fieldset>
      <legend class="mb-1 block text-sm font-medium text-stone-700">{{ label() }}</legend>
      <div class="grid grid-cols-4 gap-1.5">
        @for (name of names; track name; let i = $index) {
          @let checked = selected().has(i + 1);
          <label
            class="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm"
            [class]="
              checked
                ? 'border-green-700 bg-green-50 font-medium text-green-800'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            "
          >
            <input
              type="checkbox"
              [attr.aria-label]="name"
              [checked]="checked"
              (change)="toggle(i + 1)"
              class="h-3.5 w-3.5 accent-green-700"
            />
            {{ name.slice(0, 3) }}
          </label>
        }
      </div>
      <p class="mt-1 text-xs text-stone-500">{{ summary() || 'Kein Monat gewählt' }}</p>
    </fieldset>
  `,
})
export class MonthPicker {
  readonly label = input.required<string>();

  /** Stored value, e.g. "2,3,4"; two-way bindable with [(value)]. */
  readonly value = model('');

  protected readonly names = MONTH_NAMES;
  protected readonly selected = computed(() => new Set(parseMonths(this.value())));
  protected readonly summary = computed(() => formatMonths(this.value()));

  protected toggle(month: number): void {
    this.value.set(toggleMonth(this.value(), month));
  }
}
