import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { delayedLoading } from '../../shared/delayed-loading';
import { DragReorder, moveItem } from '../../shared/drag-reorder';
import { errorMessage } from '../../shared/errors';
import { keepFocus } from '../../shared/focus';
import { formatNumber } from '../../shared/format';
import { Suggestion, SuggestInput } from '../../shared/suggest-input/suggest-input';
import { ToastService } from '../../shared/toast/toast.service';
import { knownAttributes, nameKey, optionNamesOfOtherTypes, usageText } from '../known-attributes';
import { attributeDeleteText, filledText, typeInUseText } from '../schema-messages';
import {
  Attribute,
  FIELD_TYPE_LABELS,
  FIELD_TYPES,
  FieldType,
  Option,
  SchemaService,
} from '../schema.service';

/** A column of another type offered as name for a new column. */
interface AttributeSuggestion extends Suggestion {
  fieldType: FieldType;
}

/** What is currently renamed inline; only one field at a time. */
interface Editing {
  kind: 'type' | 'attribute' | 'option';
  id: number;
  name: string;
  originalName: string;
}

/**
 * "Arten & Schema": create, rename and delete fruit and vegetable types and
 * define, sort and delete the columns of each type, including select options.
 */
@Component({
  selector: 'app-schema-page',
  imports: [ConfirmDialog, SuggestInput],
  templateUrl: './schema-page.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
  },
})
export class SchemaPage implements OnInit {
  /** Query parameter ?art=<id>, e.g. from the entry form: the type to open first. */
  readonly art = input<string>();

  private readonly schema = inject(SchemaService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly types = this.schema.types;
  protected readonly fieldTypes = FIELD_TYPES;
  protected readonly fieldTypeLabels = FIELD_TYPE_LABELS;
  protected readonly FieldType = FieldType;
  protected readonly formatNumber = formatNumber;
  protected readonly filledText = filledText;

  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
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

  /** Columns of all types, the overall list a new column is checked against. */
  private readonly known = computed(() => knownAttributes(this.types()));

  /** Columns of other types that the selected type does not have yet. */
  protected readonly attrSuggestions = computed<AttributeSuggestion[]>(() => {
    const own = new Set((this.selected()?.attributes ?? []).map((a) => nameKey(a.name)));
    return this.known()
      .filter((k) => !own.has(nameKey(k.name)))
      .map((k) => ({ name: k.name, hint: usageText(k), fieldType: k.fieldType }));
  });

  /** The selected type already has a column with the typed name. */
  protected readonly attrExists = computed(() => {
    const key = nameKey(this.newAttrName());
    return (this.selected()?.attributes ?? []).some((a) => nameKey(a.name) === key);
  });

  /** Columns of other types with exactly the typed name. */
  protected readonly attrMatches = computed(() => {
    const key = nameKey(this.newAttrName());
    return this.attrSuggestions().filter((s) => nameKey(s.name) === key);
  });

  /** The typed name is known, but only with another field type. */
  protected readonly attrTypeDiffers = computed(
    () =>
      this.attrMatches().length > 0 &&
      !this.attrMatches().some((s) => s.fieldType === this.newAttrType()),
  );

  /** Values of equally named select columns of other types, by column id. */
  protected readonly optionSuggestions = computed(() => {
    const byId: Record<number, Suggestion[]> = {};
    for (const a of this.selected()?.attributes ?? []) {
      if (a.fieldType !== FieldType.FieldSelect) continue;
      byId[a.id] = optionNamesOfOtherTypes(this.types(), a).map((name) => ({ name }));
    }
    return byId;
  });

  protected readonly editing = signal<Editing | null>(null);
  protected readonly editUnchanged = computed(() => {
    const e = this.editing();
    return !e || !e.name.trim() || e.name.trim() === e.originalName.trim();
  });
  /** Select columns whose options are expanded. */
  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  private readonly editInput = viewChild<ElementRef<HTMLInputElement>>('editInput');
  protected readonly drag = new DragReorder();
  /** A new column order is being saved; until then further moves are ignored. */
  private reordering = false;

  // Shared confirmation dialog: text and the action to run on confirm.
  private readonly confirmDialog = viewChild.required<ConfirmDialog>('confirmDialog');
  protected readonly confirmTitle = signal('');
  protected readonly confirmMessage = signal('');
  private confirmAction: (() => Promise<void>) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.drag.cancel());
    // Focus and select text whenever an inline rename field appears.
    effect(() => {
      const input = this.editInput()?.nativeElement;
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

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
      this.toast.show(`Art „${t.name}“ angelegt`);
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
        this.toast.show(`Art „${t.name}“ gelöscht`);
      },
    );
  }

  // --- Columns ---

  protected async addAttribute(event: Event): Promise<void> {
    event.preventDefault();
    const t = this.selected();
    if (!t || !this.newAttrName().trim() || this.attrExists()) return;
    // Use the known spelling, so "farbe" does not become a second "Farbe".
    const name = this.attrMatches()[0]?.name ?? this.newAttrName().trim();
    await this.run(async () => {
      const a = await this.schema.createAttribute(t.id, name, this.newAttrType());
      this.newAttrName.set('');
      // A new select column needs options, so it opens right away.
      if (a.fieldType === FieldType.FieldSelect) this.toggleExpanded(a.id, true);
      const typeLabel = this.fieldTypeLabel(a.fieldType);
      this.toast.show(
        `Spalte „${name}“ hinzugefügt`,
        typeLabel ? `${t.name} · ${typeLabel}` : t.name,
      );
    });
  }

  /** A chosen name also sets the field type the column has in the other types. */
  protected pickAttribute(suggestion: Suggestion): void {
    const match = this.attrSuggestions().find((s) => s === suggestion);
    if (match) this.newAttrType.set(match.fieldType);
  }

  /** Moves a column one position up (-1) or down (+1). */
  protected async move(id: number, delta: -1 | 1): Promise<void> {
    const columns = this.selected()?.attributes ?? [];
    const index = columns.findIndex((a) => a.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= columns.length) return;
    await this.reorderAttribute(index, target);
    // The page may have been left while saving.
    if (!this.destroyRef.destroyed) keepFocus(this.injector);
  }

  /** Moves a column from one index to another (used by drag-and-drop). */
  protected async reorderAttribute(from: number, to: number): Promise<void> {
    const t = this.selected();
    if (!t || this.reordering) return;
    const ids = moveItem(
      (t.attributes ?? []).map((a) => a.id),
      from,
      to,
    );
    this.reordering = true;
    await this.run(() => this.schema.reorderAttributes(t.id, ids));
    this.reordering = false;
  }

  protected startDrag(event: PointerEvent, index: number, list: HTMLElement): void {
    this.drag.start(event, index, list, (from, to) => {
      void this.reorderAttribute(from, to);
    });
  }

  protected onHandleKeydown(event: KeyboardEvent, id: number): void {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      void this.move(id, -1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      void this.move(id, 1);
    }
  }

  protected askDeleteAttribute(a: Attribute): void {
    const t = this.selected();
    if (!t) return;
    const text = attributeDeleteText(a.name, t.name, a.filledCount, t.entryCount);
    this.askConfirm(text.title, text.message, async () => {
      await this.schema.deleteAttribute(a.id);
      this.toast.show(`Spalte „${a.name}“ gelöscht`, t.name);
    });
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

  /** The column already has the value typed into its "Auswahlwert hinzufügen" field. */
  protected optionExists(a: Attribute): boolean {
    const key = nameKey(this.newOptionNames()[a.id] ?? '');
    return (a.options ?? []).some((o) => nameKey(o.name) === key);
  }

  protected async addOption(event: Event, a: Attribute): Promise<void> {
    event.preventDefault();
    const name = (this.newOptionNames()[a.id] ?? '').trim();
    if (!name || this.optionExists(a)) return;
    await this.run(async () => {
      await this.schema.createOption(a.id, name);
      this.setNewOptionName(a.id, '');
      this.toast.show(`Auswahlwert „${name}“ hinzugefügt`, a.name);
    });
  }

  protected async deleteOption(o: Option): Promise<void> {
    // The backend refuses options still used by entries and explains why.
    await this.run(async () => {
      await this.schema.deleteOption(o.id);
      this.toast.show(`Auswahlwert „${o.name}“ gelöscht`);
    });
  }

  // --- Inline rename ---

  protected startEdit(kind: Editing['kind'], id: number, name: string): void {
    this.editing.set({ kind, id, name, originalName: name });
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
    if (!e || this.editUnchanged()) return;
    const trimmed = e.name.trim();
    await this.run(async () => {
      if (e.kind === 'type') {
        await this.schema.renameType(e.id, trimmed);
        this.toast.show(`Art in „${trimmed}“ umbenannt`);
      } else if (e.kind === 'attribute') {
        await this.schema.renameAttribute(e.id, trimmed);
        this.toast.show(`Spalte in „${trimmed}“ umbenannt`, this.selected()?.name);
      } else {
        await this.schema.renameOption(e.id, trimmed);
        this.toast.show(`Auswahlwert in „${trimmed}“ umbenannt`);
      }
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
