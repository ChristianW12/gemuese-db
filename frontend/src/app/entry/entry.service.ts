import { Injectable } from '@angular/core';
import { Service as EntryApi } from '../../../bindings/gemuese-db/internal/entry';
import type {
  AttributeValue,
  Entry,
  Input,
  PlantTypeRef,
  Row,
  RowInput,
  Summary,
  ValueInput,
} from '../../../bindings/gemuese-db/internal/entry';

export type { AttributeValue, Entry, Input, PlantTypeRef, Row, RowInput, Summary, ValueInput };

/** Access to the entries. Components use this instead of the generated bindings. */
@Injectable({ providedIn: 'root' })
export class EntryService {
  // Go may send null for empty lists; they are normalized to [] for easier use in templates.

  list(): Promise<Summary[]> {
    return EntryApi.List().then((list) =>
      (list ?? []).map((s) => ({ ...s, attributes: s.attributes ?? [] })),
    );
  }

  /** All entries of one type with all their fields, for the table view. */
  listByType(typeId: number): Promise<Row[]> {
    return EntryApi.ListByType(typeId).then((list) =>
      (list ?? []).map((r) => ({ ...r, attributes: r.attributes ?? [] })),
    );
  }

  /** Saves changed rows of one type together: either all of them or none. */
  updateRows(typeId: number, rows: RowInput[]): Promise<void> {
    return EntryApi.UpdateRows(typeId, rows);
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
