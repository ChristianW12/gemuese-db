import { Component, OnInit, inject, signal } from '@angular/core';
import { errorMessage } from '../../shared/errors';
import { CatalogService, Item, KIND_LABELS, Kind } from '../catalog.service';

/** One column of the manager: which kind, its heading and where its items come from. */
interface Column {
  kind: Kind;
  title: string; // plural heading, e.g. "Sorten"
  label: string; // singular, e.g. "Sorte"
  items: () => Item[];
}

/** Editing state for the inline rename field. */
interface Editing {
  kind: Kind;
  id: number;
  name: string;
}

/** Create, rename and delete varieties, genera and colors, side by side. */
@Component({
  selector: 'app-catalog-manager',
  templateUrl: './catalog-manager.html',
})
export class CatalogManager implements OnInit {
  private readonly catalogService = inject(CatalogService);
  private readonly catalog = this.catalogService.catalog;

  protected readonly columns: Column[] = [
    {
      kind: Kind.KindVariety,
      title: 'Sorten',
      label: KIND_LABELS[Kind.KindVariety],
      items: () => this.catalog().varieties ?? [],
    },
    {
      kind: Kind.KindGenus,
      title: 'Gattungen',
      label: KIND_LABELS[Kind.KindGenus],
      items: () => this.catalog().genera ?? [],
    },
    {
      kind: Kind.KindColor,
      title: 'Farben',
      label: KIND_LABELS[Kind.KindColor],
      items: () => this.catalog().colors ?? [],
    },
  ];

  /** Text in the "add" field of each column. */
  protected readonly newNames = signal<Record<string, string>>({});
  /** Last error per column, shown below its list. */
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly editing = signal<Editing | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      await this.catalogService.load();
    } catch (err) {
      this.setError(Kind.KindVariety, errorMessage(err));
    }
  }

  protected setNewName(kind: Kind, value: string): void {
    this.newNames.update((n) => ({ ...n, [kind]: value }));
  }

  protected async add(event: Event, kind: Kind): Promise<void> {
    event.preventDefault();
    const name = (this.newNames()[kind] ?? '').trim();
    if (!name) return;
    await this.run(kind, async () => {
      await this.catalogService.create(kind, name);
      this.setNewName(kind, '');
    });
  }

  protected startEdit(kind: Kind, item: Item): void {
    this.editing.set({ kind, id: item.id, name: item.name });
  }

  protected isEditing(kind: Kind, item: Item): boolean {
    const e = this.editing();
    return e !== null && e.kind === kind && e.id === item.id;
  }

  protected updateEditName(name: string): void {
    this.editing.update((e) => (e ? { ...e, name } : e));
  }

  protected async saveEdit(event: Event): Promise<void> {
    event.preventDefault();
    const e = this.editing();
    if (!e) return;
    await this.run(e.kind, async () => {
      await this.catalogService.rename(e.kind, e.id, e.name);
      this.editing.set(null);
    });
  }

  protected async remove(kind: Kind, item: Item): Promise<void> {
    // The backend refuses values still used by entries and explains why.
    await this.run(kind, () => this.catalogService.delete(kind, item.id));
  }

  /** Runs an action and shows its error in the column instead of failing silently. */
  private async run(kind: Kind, action: () => Promise<void>): Promise<void> {
    this.setError(kind, '');
    try {
      await action();
    } catch (err) {
      this.setError(kind, errorMessage(err));
    }
  }

  private setError(kind: Kind, message: string): void {
    this.errors.update((e) => ({ ...e, [kind]: message }));
  }
}
