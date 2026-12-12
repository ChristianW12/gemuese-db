import { Component, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { errorMessage } from '../../shared/errors';
import { formatNumber } from '../../shared/format';
import { attributeDeleteText, filledText, typeInUseText } from '../schema-messages';
import {
  Attribute,
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  FieldType,
  Option,
  SchemaService,
} from '../schema.service';

/** What is currently renamed inline; only one field at a time. */
interface Editing {
  kind: 'type' | 'attribute' | 'option';
  id: number;
  name: string;
}

/**
 * "Arten & Schema": create, rename and delete fruit and vegetable types and
 * define, sort and delete the columns of each type, including select options.
 */
@Component({
  selector: 'app-schema-page',
  imports: [ConfirmDialog],
  templateUrl: './schema-page.html',
})
export class SchemaPage implements OnInit {
  /** Query parameter ?art=<id>, e.g. from the entry form: the type to open first. */
  readonly art = input<string>();

  private readonly schema = inject(SchemaService);

  protected readonly types = this.schema.types;
  protected readonly fieldTypes = FIELD_TYPES;
  protected readonly fieldTypeLabels = FIELD_TYPE_LABELS;
  protected readonly FieldType = FieldType;
  protected readonly formatNumber = formatNumber;
  protected readonly filledText = filledText;

  protected readonly loading = signal(true);
  protected readonly error = signal('');

  /** The type edited on the right; defaults to the first type. */
  protected readonly selectedId = signal<number | null>(null);
  protected readonly selected = computed(() => {
    const types = this.types();
    return types.find((t) => t.id === this.selectedId()) ?? types[0] ?? null;
  });
  protected readonly typeInUse = computed(() => {
    const t = this.selected();
    return t ? typeInUseText(t.name, t.entryCount) : null;
  });

  // Form fields
  protected readonly newTypeName = signal('');
  protected readonly newAttrName = signal('');
  protected readonly newAttrType = signal<FieldType>(FieldType.FieldSelect);
  protected readonly newOptionNames = signal<Record<number, string>>({});

  protected readonly editing = signal<Editing | null>(null);
  /** Select columns whose options are expanded. */
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  // Shared confirmation dialog: text and the action to run on confirm.
  private readonly confirmDialog = viewChild.required<ConfirmDialog>('confirmDialog');
  protected readonly confirmTitle = signal('');
  protected readonly confirmMessage = signal('');
  private confirmAction: (() => Promise<void>) | null = null;

  async ngOnInit(): Promise<void> {
    // An unknown id falls back to the first type via `selected`.
    const art = Number(this.art());
    if (Number.isInteger(art) && art > 0) this.selectedId.set(art);

    await this.run(() => this.schema.load());
    this.loading.set(false);
  }

  // --- Types ---

  protected async addType(event: Event): Promise<void> {
    event.preventDefault();
    const name = this.newTypeName().trim();
    if (!name) return;
    await this.run(async () => {
      const t = await this.schema.createType(name);
      this.newTypeName.set('');
      this.selectedId.set(t.id);
    });
  }

  protected selectType(id: number): void {
    this.selectedId.set(id);
    this.editing.set(null);
    this.error.set('');
  }

  protected askDeleteType(): void {
    const t = this.selected();
    if (!t || t.entryCount > 0) return;
    this.askConfirm(
      `Art „${t.name}“ löschen?`,
      'Alle definierten Spalten dieser Art werden ebenfalls entfernt.',
      async () => {
        await this.schema.deleteType(t.id);
        this.selectedId.set(null);
      },
    );
  }

  // --- Columns ---

  protected async addAttribute(event: Event): Promise<void> {
    event.preventDefault();
    const t = this.selected();
    const name = this.newAttrName().trim();
    if (!t || !name) return;
    await this.run(async () => {
      const a = await this.schema.createAttribute(t.id, name, this.newAttrType());
      this.newAttrName.set('');
      // A new select column needs options, so it opens right away.
      if (a.fieldType === FieldType.FieldSelect) this.toggleExpanded(a.id, true);
    });
  }

  /** Moves a column one position up (-1) or down (+1). */
  protected async move(index: number, delta: -1 | 1): Promise<void> {
    const t = this.selected();
    if (!t) return;
    const ids = (t.attributes ?? []).map((a) => a.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await this.run(() => this.schema.reorderAttributes(t.id, ids));
  }

  protected askDeleteAttribute(a: Attribute): void {
    const t = this.selected();
    if (!t) return;
    const text = attributeDeleteText(a.name, t.name, a.filledCount, t.entryCount);
    this.askConfirm(text.title, text.message, () => this.schema.deleteAttribute(a.id));
  }

  protected toggleExpanded(id: number, open?: boolean): void {
    const next = new Set(this.expanded());
    if (open ?? !next.has(id)) next.add(id);
    else next.delete(id);
    this.expanded.set(next);
  }

  // --- Options ---

  protected setNewOptionName(attributeId: number, name: string): void {
    this.newOptionNames.update((n) => ({ ...n, [attributeId]: name }));
  }

  protected async addOption(event: Event, a: Attribute): Promise<void> {
    event.preventDefault();
    const name = (this.newOptionNames()[a.id] ?? '').trim();
    if (!name) return;
    await this.run(async () => {
      await this.schema.createOption(a.id, name);
      this.setNewOptionName(a.id, '');
    });
  }

  protected async deleteOption(o: Option): Promise<void> {
    // The backend refuses options still used by entries and explains why.
    await this.run(() => this.schema.deleteOption(o.id));
  }

  // --- Inline rename ---

  protected startEdit(kind: Editing['kind'], id: number, name: string): void {
    this.editing.set({ kind, id, name });
  }

  protected isEditing(kind: Editing['kind'], id: number): boolean {
    const e = this.editing();
    return e !== null && e.kind === kind && e.id === id;
  }

  protected updateEditName(name: string): void {
    this.editing.update((e) => (e ? { ...e, name } : e));
  }

  protected async saveEdit(event: Event): Promise<void> {
    event.preventDefault();
    const e = this.editing();
    if (!e) return;
    await this.run(async () => {
      if (e.kind === 'type') await this.schema.renameType(e.id, e.name);
      else if (e.kind === 'attribute') await this.schema.renameAttribute(e.id, e.name);
      else await this.schema.renameOption(e.id, e.name);
      this.editing.set(null);
    });
  }

  // --- Helpers ---

  /** German label of a field type for the badge, e.g. "Auswahl". */
  protected fieldTypeLabel(ft: FieldType): string {
    return ft === FieldType.$zero ? '' : FIELD_TYPE_LABELS[ft];
  }

  /** Runs the action of the confirmed dialog. */
  protected runConfirmed(): void {
    const action = this.confirmAction;
    this.confirmAction = null;
    if (action) void this.run(action);
  }

  private askConfirm(title: string, message: string, action: () => Promise<void>): void {
    this.confirmTitle.set(title);
    this.confirmMessage.set(message);
    this.confirmAction = action;
    this.confirmDialog().show();
  }

  /** Runs an action and shows its error instead of failing silently. */
  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await action();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }
}
