import { Injectable } from '@angular/core';
import { Service as EntryApi } from '../../../bindings/gemuese-db/internal/entry';
import type {
  AttributeValue,
  Entry,
  Input,
  PlantTypeRef,
  Summary,
  ValueInput,
} from '../../../bindings/gemuese-db/internal/entry';

export type { AttributeValue, Entry, Input, PlantTypeRef, Summary, ValueInput };

/** Access to the entries. Components use this instead of the generated bindings. */
@Injectable({ providedIn: 'root' })
export class EntryService {
  // Go may send null for empty lists; they are normalized to [] for easier use in templates.

  list(): Promise<Summary[]> {
    return EntryApi.List().then((list) =>
      (list ?? []).map((s) => ({ ...s, attributes: s.attributes ?? [] })),
    );
  }

  get(id: number): Promise<Entry> {
    return EntryApi.Get(id).then((e) => ({
      ...e,
      attributes: e.attributes ?? [],
      images: e.images ?? [],
    }));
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
