import { effect, signal, Signal } from '@angular/core';

/**
 * Delays showing a loading indicator so fast local database reads do not flash.
 * When `loading` returns to false, the returned signal becomes false immediately.
 * Must be called inside an injection context.
 */
export function delayedLoading(loading: Signal<boolean>, delayMs = 150): Signal<boolean> {
  const visible = signal(false);

  effect((onCleanup) => {
    if (!loading()) {
      visible.set(false);
      return;
    }
    const timer = setTimeout(() => visible.set(true), delayMs);
    onCleanup(() => clearTimeout(timer));
  });

  return visible.asReadonly();
}
