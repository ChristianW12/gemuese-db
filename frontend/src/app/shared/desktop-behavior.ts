import { restrictContextMenu } from './context-menu';

/**
 * Installs global listeners so the WebView behaves like a native desktop window:
 * blocks browser reload/find/print/save/zoom shortcuts, link/image dragging,
 * middle-click autoscroll, modifier-click link opening, and wheel changes on
 * focused number inputs. Returns a teardown function that removes all listeners.
 */
export function installDesktopBehaviors(
  win: Window = window,
  doc: Document = document,
): () => void {
  const onDragStart = (event: DragEvent): void => {
    if (event.target instanceof Element && event.target.closest('a, img') !== null) {
      event.preventDefault();
    }
  };

  const onDocWheel = (event: WheelEvent): void => {
    const target = event.target;
    if (
      target instanceof HTMLInputElement &&
      target.type === 'number' &&
      doc.activeElement === target
    ) {
      target.blur();
    }
  };

  const onWinWheel = (event: WheelEvent): void => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
  };

  // Registered on window in bubble phase so Angular (document:keydown) handlers run first.
  const onWinKeydown = (event: KeyboardEvent): void => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (event.key === 'F5') {
      event.preventDefault();
      return;
    }

    if (!mod) return;

    if (
      key === 'r' ||
      key === 'f' ||
      key === 'p' ||
      key === 's' ||
      event.key === '+' ||
      event.key === '=' ||
      event.key === '-' ||
      event.key === '_' ||
      event.key === '0'
    ) {
      event.preventDefault();
    }
  };

  const onMiddleButton = (event: MouseEvent): void => {
    if (event.button === 1) {
      event.preventDefault();
    }
  };

  const onWinClick = (event: MouseEvent): void => {
    if (
      (event.ctrlKey || event.metaKey || event.shiftKey) &&
      event.target instanceof Element &&
      event.target.closest('a[href]') !== null
    ) {
      event.preventDefault();
    }
  };

  doc.addEventListener('contextmenu', restrictContextMenu);
  doc.addEventListener('dragstart', onDragStart);
  doc.addEventListener('wheel', onDocWheel);
  win.addEventListener('wheel', onWinWheel, { passive: false });
  win.addEventListener('keydown', onWinKeydown);
  win.addEventListener('mousedown', onMiddleButton);
  win.addEventListener('auxclick', onMiddleButton);
  win.addEventListener('click', onWinClick);

  return () => {
    doc.removeEventListener('contextmenu', restrictContextMenu);
    doc.removeEventListener('dragstart', onDragStart);
    doc.removeEventListener('wheel', onDocWheel);
    win.removeEventListener('wheel', onWinWheel);
    win.removeEventListener('keydown', onWinKeydown);
    win.removeEventListener('mousedown', onMiddleButton);
    win.removeEventListener('auxclick', onMiddleButton);
    win.removeEventListener('click', onWinClick);
  };
}
