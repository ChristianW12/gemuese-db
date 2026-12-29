import { Injectable, signal } from '@angular/core';

/** Returns a copy of the set with the id added or, if present, removed. */
function toggled(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * Types shown in the table view and which of them are collapsed. The service
 * lives as long as the app, so editing a table or opening an entry and coming
 * back keeps them. Nothing is saved to disk: closing the app resets everything.
 */
@Injectable({ providedIn: 'root' })
export class EntryTableState {
  private readonly shownIds = signal<ReadonlySet<number>>(new Set());
  private readonly collapsedIds = signal<ReadonlySet<number>>(new Set());

  /** Ids of the types whose table is shown. */
  readonly shown = this.shownIds.asReadonly();
  /** Ids of the types whose table is collapsed. */
  readonly collapsed = this.collapsedIds.asReadonly();

  toggleShown(typeId: number): void {
    this.setShown(toggled(this.shownIds(), typeId));
  }

  /** Shows exactly these types. A type that is added again later starts expanded. */
  setShown(typeIds: Iterable<number>): void {
    const shown = new Set(typeIds);
    this.shownIds.set(shown);
    this.collapsedIds.update((ids) => new Set([...ids].filter((id) => shown.has(id))));
  }

  toggleCollapsed(typeId: number): void {
    this.collapsedIds.set(toggled(this.collapsedIds(), typeId));
  }
}
