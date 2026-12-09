import { Injectable, signal } from '@angular/core';
import { Kind, Service as CatalogApi } from '../../../bindings/gemuese-db/internal/catalog';
import type { Catalog, Item } from '../../../bindings/gemuese-db/internal/catalog';

export { Kind };
export type { Catalog, Item };

/** German labels for the three kinds, used in headings and messages. */
export const KIND_LABELS: Record<Kind.KindVariety | Kind.KindGenus | Kind.KindColor, string> = {
  [Kind.KindVariety]: 'Sorte',
  [Kind.KindGenus]: 'Gattung',
  [Kind.KindColor]: 'Farbe',
};

/**
 * Access to varieties, genera and colors.
 * Keeps the current values in a signal so all components stay in sync after changes.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly state = signal<Catalog>({ varieties: [], genera: [], colors: [] });

  /** Current values; call load() once to fill it. */
  readonly catalog = this.state.asReadonly();

  /** Loads all values from the backend. */
  async load(): Promise<void> {
    const c = await CatalogApi.All();
    // Go may send null for empty lists; normalize to [] for easier use in templates.
    this.state.set({
      varieties: c.varieties ?? [],
      genera: c.genera ?? [],
      colors: c.colors ?? [],
    });
  }

  async create(kind: Kind, name: string): Promise<Item> {
    const item = await CatalogApi.Create(kind, name);
    await this.load();
    return item;
  }

  async rename(kind: Kind, id: number, name: string): Promise<void> {
    await CatalogApi.Rename(kind, id, name);
    await this.load();
  }

  async delete(kind: Kind, id: number): Promise<void> {
    await CatalogApi.Delete(kind, id);
    await this.load();
  }
}
