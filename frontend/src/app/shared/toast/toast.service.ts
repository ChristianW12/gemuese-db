import { Injectable, signal } from '@angular/core';

/** A single notification shown at the bottom-right corner of the app. */
export interface Toast {
  readonly id: number;
  readonly title: string;
  readonly detail?: string;
}

/** Default time before a notification disappears automatically. */
const DEFAULT_DURATION_MS = 4000;
/** Maximum number of notifications shown at once. */
const MAX_TOASTS = 4;

/**
 * App-wide notification service for confirmations after saving, creating,
 * renaming or deleting. Lives at root so notifications survive route changes.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly list = signal<readonly Toast[]>([]);

  readonly toasts = this.list.asReadonly();

  /** Shows a confirmation toast and schedules auto-dismiss. */
  show(title: string, detail?: string, durationMs = DEFAULT_DURATION_MS): number {
    const id = this.nextId++;
    const toast: Toast = detail ? { id, title, detail } : { id, title };
    this.list.update((items) => {
      const next = [...items, toast];
      while (next.length > MAX_TOASTS) {
        const removed = next.shift()!;
        this.clearTimer(removed.id);
      }
      return next;
    });
    this.schedule(id, durationMs);
    return id;
  }

  dismiss(id: number): void {
    this.clearTimer(id);
    this.list.update((items) => items.filter((t) => t.id !== id));
  }

  /** Pauses auto-dismiss while the user hovers over a notification. */
  pause(id: number): void {
    this.clearTimer(id);
  }

  /** Resumes auto-dismiss after leaving a hovered notification. */
  resume(id: number, durationMs = 2000): void {
    if (!this.list().some((t) => t.id === id)) return;
    this.schedule(id, durationMs);
  }

  private schedule(id: number, durationMs: number): void {
    this.clearTimer(id);
    if (durationMs <= 0) return;
    const timer = setTimeout(() => this.dismiss(id), durationMs);
    this.timers.set(id, timer);
  }

  private clearTimer(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }
}
