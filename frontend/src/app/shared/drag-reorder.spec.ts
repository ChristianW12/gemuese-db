import { DragReorder, moveItem } from './drag-reorder';

describe('moveItem', () => {
  it('moves items forward and backward without mutating the input', () => {
    const input = ['A', 'B', 'C', 'D'];
    expect(moveItem(input, 0, 2)).toEqual(['B', 'C', 'A', 'D']);
    expect(moveItem(input, 3, 1)).toEqual(['A', 'D', 'B', 'C']);
    expect(moveItem(input, 1, 1)).toEqual(['A', 'B', 'C', 'D']);
    expect(input).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('DragReorder', () => {
  function makeList(count: number, rowHeight = 40): HTMLUListElement {
    const ul = document.createElement('ul');
    for (let i = 0; i < count; i++) {
      const li = document.createElement('li');
      li.getBoundingClientRect = () =>
        ({
          top: i * rowHeight,
          bottom: (i + 1) * rowHeight,
          height: rowHeight,
          left: 0,
          right: 200,
          width: 200,
          x: 0,
          y: i * rowHeight,
          toJSON: () => ({}),
        }) as DOMRect;
      ul.appendChild(li);
    }
    return ul;
  }

  function pointerEvent(
    type: string,
    init: { clientY?: number; button?: number } = {},
  ): PointerEvent {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientY: init.clientY ?? 0,
      button: init.button ?? 0,
    });
    return event as unknown as PointerEvent;
  }

  it('reorders an item down and shows the drop indicator line', () => {
    const drag = new DragReorder();
    const list = makeList(4);
    const reordered: [number, number][] = [];

    drag.start(pointerEvent('pointerdown'), 0, list, (from, to) => reordered.push([from, to]));
    expect(drag.draggingIndex()).toBe(0);

    // Move below the midpoint of item 2 (y = 110 -> gap 3, before item 3).
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 110 }));
    expect(drag.showLineBefore(3)).toBe(true);
    expect(drag.showLineAfter(3, 4)).toBe(false);

    window.dispatchEvent(pointerEvent('pointerup'));
    expect(reordered).toEqual([[0, 2]]);
    expect(drag.draggingIndex()).toBeNull();
  });

  it('reorders an item to the very end and shows the trailing line', () => {
    const drag = new DragReorder();
    const list = makeList(3);
    const reordered: [number, number][] = [];

    drag.start(pointerEvent('pointerdown'), 0, list, (from, to) => reordered.push([from, to]));
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 150 }));
    expect(drag.showLineAfter(2, 3)).toBe(true);

    window.dispatchEvent(pointerEvent('pointerup'));
    expect(reordered).toEqual([[0, 2]]);
  });

  it('does not reorder when dropped on its own position or cancelled with Escape', () => {
    const drag = new DragReorder();
    const list = makeList(3);
    const reordered: [number, number][] = [];

    drag.start(pointerEvent('pointerdown'), 1, list, (from, to) => reordered.push([from, to]));
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 50 }));
    expect(drag.showLineBefore(1)).toBe(false);
    expect(drag.showLineBefore(2)).toBe(false);
    window.dispatchEvent(pointerEvent('pointerup'));
    expect(reordered).toEqual([]);

    drag.start(pointerEvent('pointerdown'), 0, list, (from, to) => reordered.push([from, to]));
    window.dispatchEvent(pointerEvent('pointermove', { clientY: 110 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    window.dispatchEvent(pointerEvent('pointerup'));
    expect(reordered).toEqual([]);
    expect(drag.draggingIndex()).toBeNull();
  });
});
