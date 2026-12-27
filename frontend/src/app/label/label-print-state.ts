import { Injectable, signal } from '@angular/core';

/** A row to print: an entry, how many labels, which template (null = automatic) and small images (null = automatic). */
export interface PrintItem {
  key: number;
  entryId: number;
  count: number;
  templateId: number | null;
  imageIds: number[] | null;
}

/**
 * Selection of the print page. The service lives as long as the app, so leaving
 * the page keeps it. Nothing is saved to disk: closing the app resets everything.
 */
@Injectable({ providedIn: 'root' })
export class LabelPrintState {
  readonly items = signal<readonly PrintItem[]>([]);
  /** Template preselected for newly added entries if it fits their type. */
  readonly preferredTemplateId = signal<number | null>(null);
  /** Position of the first label on the first sheet (first group only), from 1. */
  readonly start = signal(1);

  private nextKey = 1;

  /** Returns a unique key for a new row. */
  createKey(): number {
    return this.nextKey++;
  }

  /**
   * Removes a deleted template from the selection; its rows become automatic.
   * SQLite may give the same id to a new template later.
   */
  forgetTemplate(id: number): void {
    if (this.preferredTemplateId() === id) this.preferredTemplateId.set(null);
    this.items.update((items) =>
      items.map((i) => (i.templateId === id ? { ...i, templateId: null } : i)),
    );
  }
}
