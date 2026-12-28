import { Component, ElementRef, input, signal, viewChild } from '@angular/core';

/** A single action inside a popup context menu. */
export interface PopupMenuItem {
  label: string;
  action: () => void;
}

/**
 * Reusable floating context menu positioned at cursor coordinates.
 * Call `open(event.clientX, event.clientY)` from a contextmenu handler.
 */
@Component({
  selector: 'app-popup-menu',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown)': 'onKeydown($event)',
    '(window:blur)': 'close()',
    '(window:resize)': 'close()',
    '(window:wheel)': 'onWheel($event)',
    '(document:scroll)': 'onScroll($event)',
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

  private readonly menuEl = viewChild<ElementRef<HTMLElement>>('menuEl');

  open(x: number, y: number): void {
    const padding = 8;
    const estWidth = 190;
    const estHeight = this.items().length * 36 + 16;
    const clampedX = Math.max(padding, Math.min(x, window.innerWidth - estWidth));
    const clampedY = Math.max(padding, Math.min(y, window.innerHeight - estHeight));
    this.pos.set({ x: clampedX, y: clampedY });
    this.activeIndex.set(0);
    this.isOpen.set(true);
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

  protected onDocumentClick(event: MouseEvent): void {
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

  protected onWheel(event: Event): void {
    if (!this.isOpen()) return;
    const el = this.menuEl()?.nativeElement;
    if (el && !event.composedPath().includes(el)) {
      this.close();
    }
  }

  protected onScroll(event: Event): void {
    if (!this.isOpen()) return;
    const el = this.menuEl()?.nativeElement;
    if (el && !event.composedPath().includes(el)) {
      this.close();
    }
  }
}
