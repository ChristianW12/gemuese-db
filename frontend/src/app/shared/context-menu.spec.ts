import { restrictContextMenu } from './context-menu';

/**
 * Handles right-clicks on the element like the app does. The event stops there, because
 * other specs may have loaded the Wails runtime: its listener on window needs layout
 * functions that jsdom does not have.
 */
function listen(element: HTMLElement): void {
  element.addEventListener('contextmenu', (event) => {
    restrictContextMenu(event);
    event.stopPropagation();
  });
}

describe('restrictContextMenu', () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
  });

  /** Right-clicks a new element and reports whether the menu was suppressed. */
  function suppressed(html: string): boolean {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    try {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      listen(host);
      host.firstElementChild!.dispatchEvent(event);
      return event.defaultPrevented;
    } finally {
      host.remove();
    }
  }

  it('suppresses the menu outside of text fields', () => {
    expect(suppressed('<div></div>')).toBe(true);
    expect(suppressed('<button></button>')).toBe(true);
    expect(suppressed('<input type="checkbox">')).toBe(true);
    expect(suppressed('<input type="range">')).toBe(true);
  });

  it('keeps the menu in text fields', () => {
    expect(suppressed('<input>')).toBe(false);
    expect(suppressed('<input type="text">')).toBe(false);
    expect(suppressed('<textarea></textarea>')).toBe(false);
  });

  it('keeps the menu when non-empty text is selected and suppresses it for empty selection', () => {
    const host = document.createElement('p');
    host.textContent = 'Kopierbarer Text';
    document.body.appendChild(host);
    listen(host);
    try {
      const range = document.createRange();
      range.selectNodeContents(host);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);

      const withSelection = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      host.dispatchEvent(withSelection);
      expect(withSelection.defaultPrevented).toBe(false);

      selection.removeAllRanges();
      const withoutSelection = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      host.dispatchEvent(withoutSelection);
      expect(withoutSelection.defaultPrevented).toBe(true);
    } finally {
      host.remove();
    }
  });
});
