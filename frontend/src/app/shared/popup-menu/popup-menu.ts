import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Renderer2,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

/** A single action inside a popup context menu. */
export interface PopupMenuItem {
  label: string;
  action: () => void;
}

/** Smallest distance between the menu and the edge of the window. */
const MARGIN_PX = 8;

/**
 * Reusable floating context menu positioned at cursor coordinates.
 * Call `open(event.clientX, event.clientY)` from a contextmenu handler.
 */
@Component({
  selector: 'app-popup-menu',
  host: {
    '(document:click)': 'closeOutside($event)',
    '(document:keydown)': 'onKeydown($event)',
    '(window:blur)': 'close()',
    '(window:resize)': 'close()',
    '(window:wheel)': 'closeOutside($event)',
  },
  template: `
    @if (isOpen() && items().length) {
      <div
        #menuEl
        role="menu"
        [style.left.px]="pos().x"
        [style.top.px]="pos().y"
        class="fixed z-50 min-w-44 rounded-md border border-stone-200 bg-white py-1 text-sm shadow-lg"
      >
        @for (item of items(); track item.label; let i = $index) {
          <button
            type="button"
            role="menuitem"
            (click)="run(item)"
            (mousemove)="activeIndex.set(i)"
            class="flex w-full items-center px-3 py-1.5 text-left text-stone-800 focus:outline-none"
            [class.bg-stone-100]="activeIndex() === i"
          >
            {{ item.label }}
          </button>
        }
      </div>
    }
  `,
})
export class PopupMenu {
  readonly items = input.required<readonly PopupMenuItem[]>();

  protected readonly isOpen = signal(false);
  protected readonly pos = signal({ x: 0, y: 0 });
  protected readonly activeIndex = signal(-1);

  private readonly injector = inject(Injector);
  private readonly menuEl = viewChild<ElementRef<HTMLElement>>('menuEl');

  constructor() {
    // The capture phase is needed because scroll events of elements do not bubble
    // and the element that opens the menu may stop its contextmenu event.
    const renderer = inject(Renderer2);
    const destroyRef = inject(DestroyRef);
    for (const event of ['scroll', 'contextmenu']) {
      const close = (e: Event) => this.closeOutside(e);
      destroyRef.onDestroy(renderer.listen('document', event, close, { capture: true }));
    }
  }

  open(x: number, y: number): void {
    this.pos.set({ x, y });
    this.activeIndex.set(0);
    this.isOpen.set(true);
    // The items may change together with opening, so the size is only known after rendering.
    afterNextRender(() => this.moveInsideWindow(), { injector: this.injector });
  }

  /** Moves the menu so that nothing is cut off at the right or bottom edge. */
  private moveInsideWindow(): void {
    const menu = this.menuEl()?.nativeElement;
    if (!menu) return;
    const maxX = window.innerWidth - menu.offsetWidth - MARGIN_PX;
    const maxY = window.innerHeight - menu.offsetHeight - MARGIN_PX;
    this.pos.update(({ x, y }) => ({
      x: Math.max(MARGIN_PX, Math.min(x, maxX)),
      y: Math.max(MARGIN_PX, Math.min(y, maxY)),
    }));
  }

  close(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.activeIndex.set(-1);
  }

  protected run(item: PopupMenuItem): void {
    this.close();
    item.action();
  }

  /** Closes the menu when something happens outside of it. */
  protected closeOutside(event: Event): void {
    if (!this.isOpen()) return;
    const el = this.menuEl()?.nativeElement;
    if (el && !event.composedPath().includes(el)) {
      this.close();
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.isOpen()) return;
    const list = this.items();
    if (!list.length) return;

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.activeIndex.set((this.activeIndex() + 1) % list.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.activeIndex.set((this.activeIndex() - 1 + list.length) % list.length);
        break;
      case 'Enter': {
        const item = list[this.activeIndex()];
        if (item) {
          event.preventDefault();
          this.run(item);
        }
        break;
      }
    }
  }
}
