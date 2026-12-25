import { Injectable, signal } from '@angular/core';

/** An entry to print and how many labels of it. */
export interface PrintItem {
  entryId: number;
  count: number;
}

/**
 * Selection of the print page. The service lives as long as the app, so leaving
 * the page keeps it. Nothing is saved to disk: closing the app resets everything.
 */
@Injectable({ providedIn: 'root' })
export class LabelPrintState {
  readonly items = signal<readonly PrintItem[]>([]);
  /** Template chosen by the user; null picks a fitting one automatically. */
  readonly templateId = signal<number | null>(null);
  /** Position of the first label on the first sheet, counted from 1. */
  readonly start = signal(1);
}
