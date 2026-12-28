import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { delayedLoading } from '../../shared/delayed-loading';
import { errorMessage } from '../../shared/errors';
import { ToastService } from '../../shared/toast/toast.service';
import {
  SheetGrid,
  formatDecimal,
  gridError,
  gridSize,
  labelsPerPage,
  parseDecimal,
} from '../label-layout';
import { LabelSheets } from '../label-sheets/label-sheets';
import { LabelService, SheetFormat } from '../label.service';

type Measure = Exclude<keyof SheetGrid, 'cutMarks'>;

/** The number fields of the form, in display order. */
const MEASURES: readonly { key: Measure; label: string }[] = [
  { key: 'labelWidth', label: 'Etikettbreite (mm)' },
  { key: 'labelHeight', label: 'Etiketthöhe (mm)' },
  { key: 'marginTop', label: 'Rand oben (mm)' },
  { key: 'marginBottom', label: 'Rand unten (mm)' },
  { key: 'marginLeft', label: 'Rand links (mm)' },
  { key: 'marginRight', label: 'Rand rechts (mm)' },
  { key: 'gapX', label: 'Abstand waagerecht (mm)' },
  { key: 'gapY', label: 'Abstand senkrecht (mm)' },
];

/** Starting values for a new format (3 x 6 = 18 labels on A4). */
const NEW_GRID: SheetGrid = {
  labelWidth: 60,
  labelHeight: 40,
  marginTop: 10,
  marginLeft: 10,
  marginRight: 10,
  marginBottom: 10,
  gapX: 0,
  gapY: 0,
  cutMarks: true,
};

/** "Bogenformate": size and grid of the labels on an A4 sheet. */
@Component({
  selector: 'app-sheet-format-page',
  imports: [RouterLink, ConfirmDialog, LabelSheets],
  templateUrl: './sheet-format-page.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class SheetFormatPage implements OnInit {
  private readonly labels = inject(LabelService);
  private readonly toast = inject(ToastService);

  protected readonly formats = this.labels.formats;
  protected readonly measures = MEASURES;
  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  /** The edited format; null while creating a new one. */
  protected readonly selected = signal<SheetFormat | null>(null);

  // Form fields. Measures are kept as text, so "63," can be typed.
  protected readonly name = signal('');
  protected readonly texts = signal<Record<Measure, string>>(this.toTexts(NEW_GRID));
  protected readonly cutMarks = signal(true);

  /** State at load or last save, used to disable Save until something changes. */
  private readonly ready = signal(false);
  private readonly saved = signal('');
  private readonly current = computed(() =>
    JSON.stringify({
      id: this.selected()?.id ?? null,
      name: this.name(),
      texts: this.texts(),
      cutMarks: this.cutMarks(),
    }),
  );
  protected readonly dirty = computed(() => this.ready() && this.current() !== this.saved());

  protected readonly grid = computed<SheetGrid>(() => {
    const texts = this.texts();
    const values = Object.fromEntries(MEASURES.map((m) => [m.key, parseDecimal(texts[m.key])]));
    return { ...(values as Record<Measure, number>), cutMarks: this.cutMarks() };
  });
  protected readonly gridError = computed(() => gridError(this.grid()));
  protected readonly computedGrid = computed(() => gridSize(this.grid()));
  protected readonly perPage = computed(() => labelsPerPage(this.grid()));

  /** One sheet with empty labels for the preview. */
  protected readonly previewPages = computed(() => [
    new Array<null>(labelsPerPage(this.grid())).fill(null),
  ]);

  private readonly leaveDialog = viewChild.required<ConfirmDialog>('leaveDialog');
  private answerLeave: ((leave: boolean) => void) | null = null;

  async ngOnInit(): Promise<void> {
    try {
      await this.labels.load();
      const first = this.formats()[0];
      if (first) this.select(first);
      else this.startNew();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Opens another format, or an empty form for null. Asks first if there are unsaved changes. */
  protected async open(f: SheetFormat | null): Promise<void> {
    if (!(await this.canLeave())) return;
    if (f) this.select(f);
    else this.startNew();
  }

  private select(f: SheetFormat): void {
    this.selected.set(f);
    this.name.set(f.name);
    this.texts.set(this.toTexts(f));
    this.cutMarks.set(f.cutMarks);
    this.error.set('');
    this.saved.set(this.current());
    this.ready.set(true);
  }

  private startNew(): void {
    this.selected.set(null);
    this.name.set('');
    this.texts.set(this.toTexts(NEW_GRID));
    this.cutMarks.set(NEW_GRID.cutMarks);
    this.error.set('');
    this.saved.set(this.current());
    this.ready.set(true);
  }

  protected setMeasure(key: Measure, text: string): void {
    this.texts.update((t) => ({ ...t, [key]: text }));
  }

  protected swapOrientation(): void {
    this.texts.update((t) => ({ ...t, labelWidth: t.labelHeight, labelHeight: t.labelWidth }));
  }

  /** Ctrl+S saves the current sheet format when there are unsaved changes. */
  protected onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (this.loading() || !this.dirty()) return;
    void this.save(event);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.gridError() || this.saving() || !this.dirty()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const input = { ...this.grid(), name: this.name() };
      const current = this.selected();
      const saved = current
        ? await this.labels.updateFormat(current.id, input)
        : await this.labels.createFormat(input);
      this.select(saved);
      const grid = this.computedGrid();
      const count = this.perPage();
      const detail = `${grid.columns} x ${grid.rows} = ${count} ${count === 1 ? 'Etikett' : 'Etiketten'} pro Seite`;
      this.toast.show(
        current
          ? `Bogenformat „${saved.name}“ gespeichert`
          : `Bogenformat „${saved.name}“ angelegt`,
        detail,
      );
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async delete(): Promise<void> {
    const current = this.selected();
    if (!current) return;
    this.error.set('');
    try {
      await this.labels.deleteFormat(current.id);
      this.toast.show(`Bogenformat „${current.name}“ gelöscht`);
      const first = this.formats()[0];
      if (first) this.select(first);
      else this.startNew();
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  /** Called by the router and by open() before leaving; asks if there are unsaved changes. */
  canLeave(): boolean | Promise<boolean> {
    if (!this.dirty()) return true;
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

  private toTexts(grid: SheetGrid): Record<Measure, string> {
    const entries = MEASURES.map((m) => [m.key, formatDecimal(grid[m.key])]);
    return Object.fromEntries(entries) as Record<Measure, string>;
  }
}
