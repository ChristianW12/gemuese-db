import {
  Component,
  DestroyRef,
  Injector,
  OnInit,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Entry, EntryService, Summary } from '../../entry/entry.service';
import { SchemaService } from '../../schema/schema.service';
import { Combobox, ComboboxItem } from '../../shared/combobox/combobox';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { delayedLoading } from '../../shared/delayed-loading';
import { DragReorder, moveItem } from '../../shared/drag-reorder';
import { errorMessage } from '../../shared/errors';
import { keepFocus, leaveField, refocus } from '../../shared/focus';
import { ToastService } from '../../shared/toast/toast.service';
import {
  ColumnChoice,
  FIXED_FIELDS,
  LabelContent,
  LabelData,
  NO_IMAGE,
  NamedField,
  appliesTo,
  attributesById,
  canBeMissing,
  columnChoices,
  fieldName,
  newField,
  resolveImage,
  resolveLines,
  resolveSmallImages,
  sampleData,
  syncFieldLinks,
  typesInScope,
} from '../label-fields';
import {
  IMAGE_GAP_MM,
  estimatedHeight,
  formatDecimal,
  imageLayout,
  labelsPerPage,
} from '../label-layout';
import { LabelSheets } from '../label-sheets/label-sheets';
import { LabelView } from '../label-view/label-view';
import {
  Align,
  ImagePosition,
  ImageSettings,
  Kind,
  LabelField,
  LabelService,
  TemplateInput,
} from '../label.service';
import { readNumber } from '../number-field';

/** A field in the list. key identifies it while sorting, it is never saved. */
type BuilderField = NamedField & { key: number };

/** Size of the enlarged label on screen. */
const PREVIEW_WIDTH_PX = 400;
const PREVIEW_HEIGHT_PX = 400;
const PX_PER_MM = 96 / 25.4;

/**
 * Creates or edits a label template: for which types it applies, which fields
 * it shows in which order, and how a missing value is handled.
 */
@Component({
  selector: 'app-template-builder',
  imports: [RouterLink, Combobox, ConfirmDialog, LabelView, LabelSheets],
  templateUrl: './template-builder.html',
  host: {
    class: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class TemplateBuilder implements OnInit {
  /** Route parameter :id; missing for a new template. */
  readonly id = input<string>();

  private readonly labels = inject(LabelService);
  private readonly schema = inject(SchemaService);
  private readonly entries = inject(EntryService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly Kind = Kind;
  protected readonly alignments = [
    { value: Align.AlignLeft, label: 'Links' },
    { value: Align.AlignCenter, label: 'Mitte' },
    { value: Align.AlignRight, label: 'Rechts' },
  ];
  protected readonly ImagePosition = ImagePosition;
  protected readonly imagePositions = [
    { value: ImagePosition.ImageNone, label: 'Kein Bild' },
    { value: ImagePosition.ImageLeft, label: 'Links neben dem Text' },
    { value: ImagePosition.ImageRight, label: 'Rechts neben dem Text' },
    { value: ImagePosition.ImageTop, label: 'Über dem Text' },
  ];
  protected readonly smallCounts = [
    { value: 0, label: 'Keine' },
    { value: 1, label: '1' },
    { value: 2, label: '2' },
    { value: 3, label: '3' },
    { value: 4, label: '4' },
    { value: 5, label: '5' },
  ];
  protected readonly canBeMissing = canBeMissing;
  protected readonly formatDecimal = formatDecimal;

  protected readonly types = this.schema.types;
  protected readonly formats = this.labels.formats;

  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
  protected readonly ready = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  /** Columns that were linked automatically when opening the template. */
  protected readonly addedLinks = signal<string[]>([]);

  /** Set for an existing template and after the first save. */
  protected readonly templateId = signal<number | null>(null);

  // --- Edited data ---

  protected readonly name = signal('');
  protected readonly formatId = signal(0);
  protected readonly padding = signal(2);
  protected readonly image = signal<ImageSettings>(NO_IMAGE);
  protected readonly appliesToAll = signal(true);
  protected readonly typeIds = signal<readonly number[]>([]);
  protected readonly defaultTypeIds = signal<readonly number[]>([]);
  protected readonly fields = signal<BuilderField[]>([]);
  private nextKey = 1;

  /** State at the last save, to notice unsaved changes. */
  private readonly saved = signal('');
  private readonly current = computed(() =>
    JSON.stringify([this.toInput(), [...this.wantedDefaults()].sort((a, b) => a - b)]),
  );
  protected readonly dirty = computed(() => this.ready() && this.current() !== this.saved());

  // --- Scope ---

  protected readonly scope = computed(() =>
    typesInScope({ appliesToAll: this.appliesToAll(), plantTypeIds: this.typeIds() }, this.types()),
  );

  /** Types in scope with the template that is their default so far, if another one. */
  protected readonly defaultRows = computed(() =>
    this.scope().map((t) => ({
      type: t,
      checked: this.defaultTypeIds().includes(t.id),
      replaces:
        this.labels
          .templates()
          .find((l) => l.id !== this.templateId() && l.defaultForTypeIds.includes(t.id))?.name ??
        '',
    })),
  );

  /** Marked defaults that are still in scope. */
  private readonly wantedDefaults = computed(() =>
    this.scope()
      .map((t) => t.id)
      .filter((id) => this.defaultTypeIds().includes(id)),
  );

  // --- Field picker ---

  /** Toggle: offer only columns every type in scope has. */
  protected readonly onlyCommon = signal(false);

  protected readonly fixedChoices = computed(() => {
    const used = new Set(this.fields().map((f) => f.kind));
    return FIXED_FIELDS.filter((f) => !used.has(f.kind));
  });

  private readonly unusedColumns = computed(() => {
    const used = new Set(this.fields().flatMap((f) => f.attributeIds));
    return columnChoices(this.scope()).filter((c) => !c.attributeIds.some((id) => used.has(id)));
  });
  protected readonly columns = computed(() =>
    this.unusedColumns().filter((c) => !this.onlyCommon() || !c.onlyIn.length),
  );
  protected readonly hiddenColumns = computed(
    () => this.unusedColumns().length - this.columns().length,
  );

  // --- Field list ---

  private readonly attributes = computed(() => attributesById(this.types()));

  protected readonly fieldRows = computed(() => {
    const scope = this.scope();
    const attributes = this.attributes();
    return this.fields().map((f) => {
      const isColumn = f.kind === Kind.KindAttribute;
      const having = scope.filter((t) => t.attributes?.some((a) => f.attributeIds.includes(a.id)));
      return {
        field: f,
        name: fieldName(f, attributes) || f.name || 'Unbekannte Spalte',
        orphaned: isColumn && !having.length,
        onlyIn: isColumn && having.length < scope.length ? having.map((t) => t.name) : [],
      };
    });
  });

  // --- Preview ---

  protected readonly format = computed(() => this.formats().find((f) => f.id === this.formatId()));

  private readonly allEntries = signal<Summary[]>([]);
  protected readonly sampleEntries = computed(() => {
    const ids = new Set(this.scope().map((t) => t.id));
    return this.allEntries().filter((e) => ids.has(e.plantType.id));
  });
  /** The same entries for the search field, e.g. "Afra | K-01 (Kartoffel)". */
  protected readonly sampleItems = computed<ComboboxItem[]>(() =>
    this.sampleEntries().map((e) => ({
      id: e.id,
      name: `${e.name}${e.number ? ` | ${e.number}` : ''} (${e.plantType.name})`,
    })),
  );
  /** Selection of the search field; falls back to the first entry when the scope changes. */
  protected readonly chosenSample = linkedSignal<ComboboxItem[], ComboboxItem | null>({
    source: this.sampleItems,
    computation: (items, previous) =>
      items.find((i) => i.id === previous?.value?.id) ?? items[0] ?? null,
  });
  /** The chosen entry, or the first one while the search field is empty. */
  protected readonly sample = computed(() => {
    const list = this.sampleEntries();
    return list.find((e) => e.id === this.chosenSample()?.id) ?? list[0] ?? null;
  });
  /** The complete sample entry; the list does not contain descriptions. */
  private readonly sampleEntry = signal<Entry | null>(null);

  protected readonly lines = computed(() => {
    const sample = this.sample();
    const full = this.sampleEntry();
    const data: LabelData = !sample
      ? sampleData(this.scope()[0])
      : full?.id === sample.id
        ? full
        : { ...sample, description: '' };
    return resolveLines(this.fields(), data, this.attributes());
  });

  protected readonly content = computed<LabelContent>(() => {
    const sample = this.sample();
    const imgSettings = this.image();
    // Without an entry the preview shows at least where the image(s) will be.
    const image = sample
      ? resolveImage(imgSettings, sample.coverUrl)
      : resolveImage({ ...imgSettings, hideIfMissing: false }, '');
    let smallImages: string[] = [];
    if (imgSettings.position !== ImagePosition.ImageNone && imgSettings.smallCount > 0) {
      if (!sample) {
        smallImages = new Array<string>(imgSettings.smallCount).fill('');
      } else {
        const full = this.sampleEntry();
        if (full?.id === sample.id) {
          smallImages = resolveSmallImages(imgSettings, full.images ?? [], null);
        }
      }
    }
    return { lines: this.lines(), image, smallImages };
  });
  /** Explains why the preview shows no image. */
  protected readonly sampleWithoutImage = computed(() => {
    const sample = this.sample();
    const wanted = this.image().position !== ImagePosition.ImageNone;
    return wanted && sample && !sample.coverUrl ? sample.name : '';
  });
  /** Explains when the sample entry has fewer additional images than smallCount. */
  protected readonly sampleSmallImageHint = computed(() => {
    const sample = this.sample();
    const full = this.sampleEntry();
    const { position, smallCount } = this.image();
    if (!sample || position === ImagePosition.ImageNone || smallCount <= 0) return '';
    if (full?.id !== sample.id) return '';
    const extra = (full.images ?? []).filter((img) => !img.isCover).length;
    if (extra >= smallCount) return '';
    if (extra === 0) return `„${sample.name}“ hat keine weiteren Bilder.`;
    return `„${sample.name}“ hat nur ${extra} ${extra === 1 ? 'weiteres Bild' : 'weitere Bilder'}.`;
  });

  /** Hint when the cover or small images are printed smaller than chosen. */
  protected readonly imageHint = computed(() => {
    const f = this.format();
    const img = this.image();
    if (!f || img.position === ImagePosition.ImageNone) return '';
    const layout = imageLayout(img, f, this.padding());
    const parts: string[] = [];
    if (layout.cover < img.size) {
      parts.push(`das Cover auf ${formatDecimal(layout.cover)} mm`);
    }
    if (img.smallCount > 0 && layout.small < img.smallSize) {
      parts.push(`die kleinen Bilder auf ${formatDecimal(layout.small)} mm`);
    }
    if (!parts.length) return '';
    return `Auf diesem Etikett wird ${parts.join(' und ')} verkleinert, damit alles Platz hat.`;
  });

  /** One full sheet with the sample label on every position. */
  protected readonly sheet = computed(() => {
    const f = this.format();
    return f ? [new Array(labelsPerPage(f)).fill(this.content())] : [];
  });

  /** Enlarges or shrinks the single label to the space next to the form. */
  protected readonly previewScale = computed(() => {
    const f = this.format();
    if (!f) return 1;
    return Math.min(
      PREVIEW_WIDTH_PX / (f.labelWidth * PX_PER_MM),
      PREVIEW_HEIGHT_PX / (f.labelHeight * PX_PER_MM),
    );
  });

  /** Warning when the padding leaves no room or all fields together need more height than the label has. */
  protected readonly spaceWarning = computed(() => {
    const f = this.format();
    if (!f) return '';
    const inner = f.labelHeight - 2 * this.padding();
    // Same rule as paddingFits in internal/label/validate.go.
    if (inner <= 0 || f.labelWidth - 2 * this.padding() <= 0) {
      return 'Der Innenabstand lässt auf dem Etikett keinen Platz für Inhalt.';
    }
    const img = this.image();
    const usedByImage =
      img.position === ImagePosition.ImageTop
        ? imageLayout(img, f, this.padding()).height + IMAGE_GAP_MM
        : 0;
    const available = Math.max(0, inner - usedByImage);
    const needed = estimatedHeight(this.fields());
    if (needed <= available) return '';
    const mm = (n: number) => formatDecimal(Math.round(n * 10) / 10);
    return `Die Felder brauchen bis zu ${mm(needed)} mm Höhe, auf dem Etikett sind ${mm(available)} mm frei. Was nicht passt, wird unten abgeschnitten.`;
  });

  private readonly leaveDialog = viewChild.required<ConfirmDialog>('leaveDialog');
  private answerLeave: ((leave: boolean) => void) | null = null;
  protected readonly drag = new DragReorder();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.drag.cancel());
    // Loads the complete sample entry whenever another one is shown.
    effect(() => {
      const id = this.sample()?.id;
      if (id === undefined || untracked(this.sampleEntry)?.id === id) return;
      this.entries.get(id).then(
        (e) => this.sampleEntry.set(e),
        // The preview then simply has no description.
        (err) => console.error('sample entry', err),
      );
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [, , list] = await Promise.all([
        this.schema.load(),
        this.labels.load(),
        this.entries.list(),
      ]);
      this.allEntries.set(list);
      this.open();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Fills the form with the template from the route or with a new one. */
  private open(): void {
    const id = this.id();
    if (id === undefined) {
      this.formatId.set(this.formats()[0]?.id ?? 0);
      this.addField(newField(Kind.KindName));
      this.saved.set(this.current());
      this.ready.set(true);
      return;
    }

    const t = this.labels.templates().find((x) => x.id === Number(id));
    if (!t) throw new Error('Die Vorlage existiert nicht mehr');
    this.templateId.set(t.id);
    this.name.set(t.name);
    this.formatId.set(t.sheetFormatId);
    this.padding.set(t.padding);
    this.image.set(t.image);
    this.appliesToAll.set(t.appliesToAll);
    this.typeIds.set(t.plantTypeIds);
    this.defaultTypeIds.set(t.defaultForTypeIds);
    for (const f of t.fields) this.addField(f);
    this.saved.set(this.current());
    // New types may have got columns with the same name since the last save.
    this.addedLinks.set(this.syncLinks());
    this.ready.set(true);
  }

  // --- Scope actions ---

  protected setAppliesToAll(all: boolean): void {
    this.appliesToAll.set(all);
    this.syncLinks();
  }

  protected toggleType(id: number): void {
    this.typeIds.update((ids) => toggle(ids, id));
    this.syncLinks();
  }

  protected toggleDefault(id: number): void {
    this.defaultTypeIds.update((ids) => toggle(ids, id));
  }

  private syncLinks(): string[] {
    const { fields, added } = syncFieldLinks(this.fields(), this.scope(), this.types());
    this.fields.set(fields);
    return added;
  }

  // --- Field actions ---

  protected addFixed(kind: Kind): void {
    this.addField(newField(kind));
  }

  protected addColumn(c: ColumnChoice): void {
    this.addField(newField(Kind.KindAttribute, c.attributeIds));
  }

  private addField(f: LabelField): void {
    const name = fieldName(f, this.attributes());
    this.fields.update((list) => [...list, { ...f, name, key: this.nextKey++ }]);
  }

  protected removeField(key: number): void {
    this.fields.update((list) => list.filter((f) => f.key !== key));
  }

  /** Moves a field one position up (-1) or down (+1). */
  protected move(index: number, delta: -1 | 1): void {
    const target = index + delta;
    if (target < 0 || target >= this.fields().length) return;
    this.reorderField(index, target);
    keepFocus(this.injector);
  }

  /** Moves a field from one index to another (used by drag-and-drop). */
  protected reorderField(from: number, to: number): void {
    this.fields.update((list) => moveItem(list, from, to));
  }

  protected startDrag(event: PointerEvent, index: number, list: HTMLElement): void {
    this.drag.start(event, index, list, (from, to) => this.reorderField(from, to));
  }

  protected onHandleKeydown(event: KeyboardEvent, index: number): void {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.move(index, -1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.move(index, 1);
    }
  }

  protected change(key: number, change: Partial<LabelField>): void {
    this.fields.update((list) => list.map((f) => (f.key === key ? { ...f, ...change } : f)));
  }

  protected changeFontSize(f: BuilderField, event: Event): void {
    this.change(f.key, { fontSize: readNumber(event, { min: 4, max: 72, previous: f.fontSize }) });
  }

  protected changeMaxLines(f: BuilderField, event: Event): void {
    const limits = { min: 1, max: 20, previous: f.maxLines, integer: true };
    this.change(f.key, { maxLines: readNumber(event, limits) });
  }

  protected changePadding(event: Event): void {
    this.padding.set(readNumber(event, { min: 0, max: 100, previous: this.padding() }));
  }

  protected changeImage(change: Partial<ImageSettings>): void {
    this.image.update((image) => ({ ...image, ...change }));
  }

  protected changeImageSize(event: Event): void {
    this.changeImage({
      size: readNumber(event, { min: 5, max: 200, previous: this.image().size }),
    });
  }

  protected changeSmallCount(value: string): void {
    this.changeImage({ smallCount: Number(value) });
  }

  protected changeSmallSize(event: Event): void {
    this.changeImage({
      smallSize: readNumber(event, { min: 4, max: 30, previous: this.image().smallSize }),
    });
  }

  /** "nur bei Tomate, Paprika"; long lists are shortened. */
  protected onlyInText(names: readonly string[]): string {
    const shown = names.slice(0, 3).join(', ');
    return names.length > 3
      ? `nur bei ${shown} und ${names.length - 3} weiteren`
      : `nur bei ${shown}`;
  }

  // --- Save and leave ---

  private toInput(): TemplateInput {
    return {
      name: this.name(),
      sheetFormatId: this.formatId(),
      appliesToAll: this.appliesToAll(),
      plantTypeIds: this.appliesToAll() ? [] : [...this.typeIds()].sort((a, b) => a - b),
      padding: this.padding(),
      image: this.image(),
      // Only the stored properties, without the name and key of the builder.
      fields: this.fields().map((f) => ({
        kind: f.kind,
        text: f.text,
        attributeIds: [...f.attributeIds].sort((a, b) => a - b),
        showLabel: f.showLabel,
        hideIfMissing: f.hideIfMissing,
        fontSize: f.fontSize,
        bold: f.bold,
        align: f.align,
        maxLines: f.maxLines,
      })),
    };
  }

  /** Ctrl+S saves the template when there are unsaved changes. */
  protected async onKeydown(event: KeyboardEvent): Promise<void> {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    // Number fields take over the typed text only when they are left.
    const field = leaveField();
    if (this.dirty()) await this.save(event);
    refocus(field);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving() || !this.dirty()) return;
    this.saving.set(true);
    this.error.set('');
    try {
      const id = this.templateId();
      const wanted = this.wantedDefaults();
      const t = id
        ? await this.labels.updateTemplate(id, this.toInput())
        : await this.labels.createTemplate(this.toInput());
      // Remembered right away: if a default fails, saving again must not create a second template.
      this.templateId.set(t.id);
      await this.saveDefaults(t.id, t.defaultForTypeIds, wanted);
      this.saved.set(this.current());
      const fmtName = this.format()?.name;
      this.toast.show(
        id ? `Vorlage „${t.name}“ gespeichert` : `Vorlage „${t.name}“ angelegt`,
        fmtName ? `Bogenformat: ${fmtName}` : undefined,
      );
      await this.router.navigate(['/etiketten']);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Writes only the defaults that changed. */
  private async saveDefaults(
    templateId: number,
    before: readonly number[],
    wanted: readonly number[],
  ): Promise<void> {
    for (const typeId of wanted) {
      if (!before.includes(typeId)) await this.labels.setDefaultTemplate(typeId, templateId);
    }
    for (const typeId of before) {
      if (!wanted.includes(typeId)) await this.labels.setDefaultTemplate(typeId, null);
    }
  }

  /** Called by the router before leaving; asks if there are unsaved changes. */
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
}

/** Adds or removes an id. */
function toggle(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
