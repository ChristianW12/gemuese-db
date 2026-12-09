import { Injectable } from '@angular/core';
import { Service as EntryApi } from '../../../bindings/gemuese-db/internal/entry';
import type { Entry, Input, Summary } from '../../../bindings/gemuese-db/internal/entry';

export type { Entry, Input, Summary };

/** Access to the entries. Components use this instead of the generated bindings. */
@Injectable({ providedIn: 'root' })
export class EntryService {
  list(): Promise<Summary[]> {
    return EntryApi.List().then((list) => list ?? []);
  }

  get(id: number): Promise<Entry> {
    return EntryApi.Get(id).then((e) => ({ ...e, images: e.images ?? [] }));
  }

  create(input: Input): Promise<Entry> {
    return EntryApi.Create(input);
  }

  update(id: number, input: Input): Promise<Entry> {
    return EntryApi.Update(id, input);
  }

  delete(id: number): Promise<void> {
    return EntryApi.Delete(id);
  }
}
