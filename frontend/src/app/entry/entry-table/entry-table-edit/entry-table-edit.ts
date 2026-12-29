import {
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { nameKey } from '../../../schema/known-attributes';
import { Attribute, FieldType, PlantType, SchemaService } from '../../../schema/schema.service';
import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';
import { delayedLoading } from '../../../shared/delayed-loading';
import { errorMessage } from '../../../shared/errors';
import { MonthPicker } from '../../../shared/month-picker/month-picker';
import { formatMonths } from '../../../shared/months';
import type { Suggestion } from '../../../shared/suggest-input/suggest-input';
import { ToastService } from '../../../shared/toast/toast.service';
import { selectItems, suggestionKey, valueSuggestions } from '../../entry-form/attribute-values';
import { EntryService } from '../../entry.service';
import { EditRow } from './edit-row';
import { EditRowCells } from './edit-row-cells';

/**
 * Edits all entries of one type in a table. Route "tabelle/:id/bearbeiten",
 * where :id is the type. Only changed rows are saved, all of them together.
 * The type of an entry can only be changed in the form of the entry.
 */
@Component({
  selector: 'app-entry-table-edit',
  imports: [RouterLink, ConfirmDialog, EditRowCells, MonthPicker],
  templateUrl: './entry-table-edit.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class EntryTableEdit implements OnInit {
  /** Route parameter :id (the type), bound via withComponentInputBinding(). */
  readonly id = input.required<string>();

  private readonly entries = inject(EntryService);
  private readonly schema = inject(SchemaService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly type = signal<PlantType | null>(null);
  protected readonly attributes = computed<Attribute[]>(() => this.type()?.attributes ?? []);
  protected readonly rows = signal<EditRow[]>([]);

  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly changedRows = computed(() => this.rows().filter((r) => r.changed()));
  protected readonly invalidCount = computed(
    () => this.changedRows().filter((r) => !r.valid()).length,
  );
  protected readonly canSave = computed(
    () => this.changedRows().length > 0 && this.invalidCount() === 0 && !this.saving(),
  );

  /** Values used in text and number columns of all types, by suggestionKey. */
  private storedValues = new Map<string, Suggestion[]>();

  /** The month cell that is being edited in the dialog. */
  protected readonly monthsCell = signal<{ row: EditRow; attribute: Attribute } | null>(null);
  /** Months already used in the column. They stay the same while the dialog is open. */
  protected readonly usedMonths = computed(() => {
    const cell = this.monthsCell();
    return cell ? untracked(() => this.suggestionsFor(cell.attribute)) : [];
  });
  protected readonly formatMonths = formatMonths;
  private readonly monthsDialog = viewChild.required<ElementRef<HTMLDialogElement>>('monthsDialog');

  private readonly leaveDialog = viewChild.required<ConfirmDialog>('leaveDialog');
  private answerLeave: ((leave: boolean) => void) | null = null;

  async ngOnInit(): Promise<void> {
    try {
      const typeId = Number(this.id());
      const [list, all] = await Promise.all([
        this.entries.listByType(typeId),
        this.entries.list(),
        this.schema.load(),
      ]);
      this.storedValues = valueSuggestions(all);
      const type = this.schema.types().find((t) => t.id === typeId);
      if (!type) {
        this.error.set('Die Art existiert nicht mehr');
        return;
      }
      this.type.set(type);
      this.rows.set(list.map((row) => new EditRow(row, type.attributes ?? [])));
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Ctrl+S saves the table when there are unsaved changes. */
  protected onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    void this.save();
  }

  /**
   * The values that already exist in a column: options, values of equally named
   * columns of other types and everything in this table, also if not saved yet.
   */
  protected readonly suggestionsFor = (attribute: Attribute): Suggestion[] => {
    const isSelect = attribute.fieldType === FieldType.FieldSelect;
    const names = isSelect
      ? selectItems(this.schema.types(), attribute).map((o) => o.name)
      : (this.storedValues.get(suggestionKey(attribute)) ?? []).map((s) => s.name);
    // Options are the same regardless of case, other texts are not.
    const key = (name: string) => (isSelect ? nameKey(name) : name);
    const seen = new Set(names.map(key));
    for (const row of this.rows()) {
      const value = row.valueToOffer(attribute);
      if (value === '' || seen.has(key(value))) continue;
      seen.add(key(value));
      names.push(value);
    }
    return names.map((name) => ({ name }));
  };

  protected openMonths(row: EditRow, attribute: Attribute): void {
    this.monthsCell.set({ row, attribute });
    this.monthsDialog().nativeElement.showModal();
  }

  /** Saves the changed rows and returns to the tables shown before. */
  protected async save(): Promise<void> {
    const type = this.type();
    if (!type || !this.canSave()) return;

    this.saving.set(true);
    this.error.set('');
    try {
      const rows = this.changedRows();
      const inputs = rows.map((r) => r.input());
      await this.entries.updateRows(type.id, inputs);
      // Anything typed while saving stays unsaved and is asked about on leaving.
      rows.forEach((r, i) => r.markSaved(inputs[i]));
      this.toast.show(
        rows.length === 1 ? '1 Eintrag gespeichert' : `${rows.length} Einträge gespeichert`,
        type.name,
      );
      await this.router.navigate(['/tabelle']);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Called by the router before leaving; asks if there are unsaved changes. */
  canLeave(): boolean | Promise<boolean> {
    if (!this.changedRows().length) return true;
    this.answerLeave?.(false); // a second navigation while the dialog is open
    return new Promise<boolean>((resolve) => {
      this.answerLeave = resolve;
      this.leaveDialog().show();
    });
  }

  protected leave(confirmed: boolean): void {
    this.answerLeave?.(confirmed);
    this.answerLeave = null;
  }
}
