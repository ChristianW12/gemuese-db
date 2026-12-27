import { restrictContextMenu } from './context-menu';

describe('restrictContextMenu', () => {
  /** Right-clicks a new element and reports whether the menu was suppressed. */
  function suppressed(html: string): boolean {
    const host = document.createElement('div');
    host.innerHTML = html;
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    host.addEventListener('contextmenu', restrictContextMenu);
    host.firstElementChild!.dispatchEvent(event);
    return event.defaultPrevented;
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
});
