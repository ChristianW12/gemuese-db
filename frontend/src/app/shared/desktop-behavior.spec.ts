import { installDesktopBehaviors } from './desktop-behavior';

describe('installDesktopBehaviors', () => {
  let teardown: () => void;

  beforeEach(() => {
    teardown = installDesktopBehaviors(window, document);
  });

  afterEach(() => {
    teardown();
  });

  function dispatchKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    return event;
  }

  it('blocks browser reload, find, print and save shortcuts', () => {
    expect(dispatchKey('F5').defaultPrevented).toBe(true);
    expect(dispatchKey('r', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('f', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('p', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('s', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('a', { ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('blocks zoom keyboard shortcuts and ctrl+wheel', () => {
    expect(dispatchKey('+', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('=', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('-', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('_', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(dispatchKey('0', { ctrlKey: true }).defaultPrevented).toBe(true);

    const ctrlWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true });
    window.dispatchEvent(ctrlWheel);
    expect(ctrlWheel.defaultPrevented).toBe(true);

    const normalWheel = new WheelEvent('wheel', { bubbles: true, cancelable: true });
    window.dispatchEvent(normalWheel);
    expect(normalWheel.defaultPrevented).toBe(false);
  });

  it('blocks middle-click autoscroll and modifier-click on links', () => {
    const link = document.createElement('a');
    link.href = '#/eintraege';
    document.body.appendChild(link);
    try {
      const midDown = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true });
      link.dispatchEvent(midDown);
      expect(midDown.defaultPrevented).toBe(true);

      const midAux = new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true });
      link.dispatchEvent(midAux);
      expect(midAux.defaultPrevented).toBe(true);

      const ctrlClick = new MouseEvent('click', {
        button: 0,
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      link.dispatchEvent(ctrlClick);
      expect(ctrlClick.defaultPrevented).toBe(true);

      const normalClick = new MouseEvent('click', { button: 0, bubbles: true, cancelable: true });
      link.dispatchEvent(normalClick);
      expect(normalClick.defaultPrevented).toBe(false);
    } finally {
      link.remove();
    }
  });

  it('prevents dragging links and images', () => {
    const link = document.createElement('a');
    const img = document.createElement('img');
    link.appendChild(img);
    document.body.appendChild(link);
    try {
      const imgDrag = new Event('dragstart', { bubbles: true, cancelable: true });
      img.dispatchEvent(imgDrag);
      expect(imgDrag.defaultPrevented).toBe(true);

      const linkDrag = new Event('dragstart', { bubbles: true, cancelable: true });
      link.dispatchEvent(linkDrag);
      expect(linkDrag.defaultPrevented).toBe(true);
    } finally {
      link.remove();
    }
  });

  it('blurs a focused number input on wheel events', () => {
    const input = document.createElement('input');
    input.type = 'number';
    document.body.appendChild(input);
    try {
      input.focus();
      expect(document.activeElement).toBe(input);

      input.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true }));
      expect(document.activeElement).not.toBe(input);
    } finally {
      input.remove();
    }
  });
});
