import { signal } from '@angular/core';

/**
 * Pointer-based vertical list reordering using a dedicated drag handle.
 * Avoids HTML5 drag-and-drop conflicts with Wails' OS file-drop handler and
 * exposes live signals for the dragged item and the insertion line.
 */
export class DragReorder {
  /** Index of the item currently being dragged, or null when idle. */
  readonly draggingIndex = signal<number | null>(null);
  /** Insertion gap index (0..count) while dragging, or null when idle. */
  readonly dropIndex = signal<number | null>(null);

  private cleanup: (() => void) | null = null;

  /**
   * Starts tracking a drag from the handle's pointerdown event.
   * Calls `onReorder(from, to)` when dropped at a different position.
   */
  start(
    event: PointerEvent,
    fromIndex: number,
    list: HTMLElement,
    onReorder: (from: number, to: number) => void,
  ): void {
    // Only primary mouse button (or touch/pen).
    if (event.button !== 0) return;
    event.preventDefault();
    this.cancel();

    this.draggingIndex.set(fromIndex);
    this.dropIndex.set(fromIndex);

    const computeGap = (clientY: number): number => {
      const items = [...list.children];
      for (let i = 0; i < items.length; i++) {
        const rect = items[i].getBoundingClientRect();
        if (clientY < rect.top + rect.height / 2) return i;
      }
      return items.length;
    };

    const onMove = (e: PointerEvent): void => {
      this.dropIndex.set(computeGap(e.clientY));
    };

    const finish = (commit: boolean): void => {
      const from = this.draggingIndex();
      const gap = this.dropIndex();
      this.cancel();
      if (!commit || from === null || gap === null) return;
      // Dropping right before or after the dragged row leaves it in place.
      if (gap === from || gap === from + 1) return;
      const to = gap > from ? gap - 1 : gap;
      onReorder(from, to);
    };

    const onUp = (): void => finish(true);
    const onCancel = (): void => finish(false);
    const onKeydown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKeydown);
    document.body.classList.add('cursor-grabbing');

    this.cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKeydown);
      document.body.classList.remove('cursor-grabbing');
    };
  }

  /** True when the insertion line should appear above row `index`. */
  showLineBefore(index: number): boolean {
    const from = this.draggingIndex();
    const gap = this.dropIndex();
    return from !== null && gap === index && gap !== from && gap !== from + 1;
  }

  /** True when the insertion line should appear below the last row. */
  showLineAfter(index: number, count: number): boolean {
    const from = this.draggingIndex();
    const gap = this.dropIndex();
    return from !== null && index === count - 1 && gap === count && from !== count - 1;
  }

  cancel(): void {
    this.cleanup?.();
    this.cleanup = null;
    this.draggingIndex.set(null);
    this.dropIndex.set(null);
  }
}

/** Returns a copy of `list` with the item at `from` moved to `to`. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
