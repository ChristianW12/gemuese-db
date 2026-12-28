import { Injector, afterNextRender } from '@angular/core';

/**
 * Takes the focus from the active field and returns the field. Some fields only
 * take over their text when they are left, which a shortcut like Ctrl+S does not do.
 */
export function leaveField(): HTMLElement | null {
  const field = document.activeElement as HTMLElement | null;
  field?.blur();
  return field;
}

/** Focuses the element again, unless something else got the focus in the meantime. */
export function refocus(element: HTMLElement | null): void {
  if (document.activeElement === document.body) element?.focus({ preventScroll: true });
}

/**
 * Keeps the focus where it is during the next rendering. Sorting moves rows in
 * the DOM, which would take the focus away from the button that was just used.
 */
export function keepFocus(injector: Injector): void {
  const element = document.activeElement as HTMLElement | null;
  afterNextRender(() => refocus(element), { injector });
}
