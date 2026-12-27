import { Injectable, signal } from '@angular/core';
import { FieldType, Service as SchemaApi } from '../../../bindings/gemuese-db/internal/schema';
import type { Attribute, Option, PlantType } from '../../../bindings/gemuese-db/internal/schema';

export { FieldType };
export type { Attribute, Option, PlantType };

/** German labels for the field types, used in badges and the type picker. */
export const FIELD_TYPE_LABELS: Record<Exclude<FieldType, FieldType.$zero>, string> = {
  [FieldType.FieldSelect]: 'Auswahl',
  [FieldType.FieldText]: 'Text',
  [FieldType.FieldNumber]: 'Zahl',
  [FieldType.FieldDate]: 'Datum',
  [FieldType.FieldMonths]: 'Monate',
  [FieldType.FieldBoolean]: 'Ja/Nein',
};

/** Field types in the order offered when adding a column. */
export const FIELD_TYPES = Object.keys(FIELD_TYPE_LABELS) as Exclude<FieldType, FieldType.$zero>[];

/** Go may send null for empty lists; this turns them into [] for easier use in templates. */
function normalize(types: PlantType[] | null): PlantType[] {
  return (types ?? []).map((t) => ({
    ...t,
    attributes: (t.attributes ?? []).map((a) => ({ ...a, options: a.options ?? [] })),
  }));
}

/**
 * Access to fruit and vegetable types, their columns and select options.
 * Keeps the current schema in a signal so all components stay in sync after changes.
 */
@Injectable({ providedIn: 'root' })
export class SchemaService {
  private readonly state = signal<PlantType[]>([]);

  /** Current types sorted by name; call load() once to fill it. */
  readonly types = this.state.asReadonly();

  async load(): Promise<void> {
    this.state.set(normalize(await SchemaApi.ListTypes()));
  }

  async createType(name: string): Promise<PlantType> {
    const t = await SchemaApi.CreateType(name);
    await this.load();
    return t;
  }

  async renameType(id: number, name: string): Promise<void> {
    await SchemaApi.RenameType(id, name);
    await this.load();
  }

  async deleteType(id: number): Promise<void> {
    await SchemaApi.DeleteType(id);
    await this.load();
  }

  async createAttribute(typeId: number, name: string, fieldType: FieldType): Promise<Attribute> {
    const a = await SchemaApi.CreateAttribute(typeId, name, fieldType);
    await this.load();
    return a;
  }

  async renameAttribute(id: number, name: string): Promise<void> {
    await SchemaApi.RenameAttribute(id, name);
    await this.load();
  }

  async reorderAttributes(typeId: number, orderedIds: number[]): Promise<void> {
    await SchemaApi.ReorderAttributes(typeId, orderedIds);
    await this.load();
  }

  async deleteAttribute(id: number): Promise<void> {
    await SchemaApi.DeleteAttribute(id);
    await this.load();
  }

  async createOption(attributeId: number, name: string): Promise<Option> {
    const o = await SchemaApi.CreateOption(attributeId, name);
    await this.load();
    return o;
  }

  async renameOption(id: number, name: string): Promise<void> {
    await SchemaApi.RenameOption(id, name);
    await this.load();
  }

  async deleteOption(id: number): Promise<void> {
    await SchemaApi.DeleteOption(id);
    await this.load();
  }
}
