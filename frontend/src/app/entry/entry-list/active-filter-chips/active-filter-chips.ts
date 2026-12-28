import {
  Component,
  DestroyRef,
  ElementRef,
  afterEveryRender,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { ActiveFilter } from '../entry-filter';

/**
 * Active filters as chips on one line. When they no longer fit, the overflow is
 * hidden and a button "Alle Filter (N)" opens a floating panel listing every
 * filter, each with its own remove button.
 */
@Component({
  selector: 'app-active-filter-chips',
  host: {
    class: 'relative flex min-w-0 flex-1 items-center gap-2',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <div #box class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap">
      @for (f of filters(); track f.sectionId + ':' + f.key) {
        <button
          type="button"
          (click)="remove.emit(f)"
          [attr.aria-label]="'Filter ' + f.label + ' entfernen'"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs text-green-800 hover:bg-green-100"
        >
          <span>{{ f.label }}</span>
          <span aria-hidden="true" class="text-sm leading-none">&times;</span>
        </button>
      }
    </div>

    @if (overflowing()) {
      <button
        type="button"
        (click)="open.set(!open())"
        [attr.aria-expanded]="open()"
        aria-haspopup="dialog"
        class="shrink-0 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
      >
        Alle Filter ({{ filters().length }})
      </button>

      @if (open()) {
        <div
          role="dialog"
          aria-label="Angewendete Filter"
          class="absolute right-0 top-full z-30 mt-2 w-80 rounded-lg border border-stone-200 bg-white p-2 shadow-lg"
        >
          <p class="px-2 py-1 text-xs font-medium text-stone-500">Angewendete Filter</p>
          <ul class="max-h-80 overflow-y-auto overscroll-contain">
            @for (f of filters(); track f.sectionId + ':' + f.key) {
              <li
                class="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-sm text-stone-800 hover:bg-stone-50"
              >
                <span class="min-w-0 truncate">{{ f.label }}</span>
                <button
                  type="button"
                  (click)="remove.emit(f)"
                  [attr.aria-label]="'Filter ' + f.label + ' entfernen'"
                  class="shrink-0 rounded px-1.5 text-base leading-none text-stone-400 hover:bg-stone-100 hover:text-red-700"
                >
                  &times;
                </button>
              </li>
            }
          </ul>
        </div>
      }
    }
  `,
})
export class ActiveFilterChips {
  readonly filters = input.required<ActiveFilter[]>();
  readonly remove = output<ActiveFilter>();

  /** True when the chips are wider than the space they have. */
  protected readonly overflowing = signal(false);
  protected readonly open = signal(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  constructor() {
    // Adding or removing chips changes their width: measure after every render.
    afterEveryRender(() => this.measure());

    // Resizing the window changes the available width.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.box().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private measure(): void {
    const el = this.box().nativeElement;
    const overflowing = el.scrollWidth > el.clientWidth + 1;
    if (overflowing !== this.overflowing()) this.overflowing.set(overflowing);
    // Once everything fits again, the panel is no longer needed.
    if (!overflowing && this.open()) this.open.set(false);
  }

  /** Closes the panel on a click outside. composedPath() still contains
   *  buttons that were removed from the page by the click itself. */
  protected onDocumentClick(event: MouseEvent): void {
    if (this.open() && !event.composedPath().includes(this.host.nativeElement)) {
      this.open.set(false);
    }
  }
}
