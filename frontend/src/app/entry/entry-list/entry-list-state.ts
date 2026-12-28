import { Injectable, signal } from '@angular/core';
import { Availability, emptySelection } from './entry-filter';

/**
 * Search, filters and scroll position of the entry list. The service lives as
 * long as the app, so leaving the list (e.g. to open an entry) and coming back
 * keeps them. Nothing is saved to disk: closing the app resets everything.
 */
@Injectable({ providedIn: 'root' })
export class EntryListState {
  readonly query = signal('');
  readonly selection = signal(emptySelection());
  readonly availability = signal<Availability>('all');
  readonly scrollTop = signal(0);
}
