import {
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { searchText } from '../../entry/entry-list/entry-filter';
import { Entry, EntryService, Summary } from '../../entry/entry.service';
import { SchemaService } from '../../schema/schema.service';
import { errorMessage } from '../../shared/errors';
import { formatNumber } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import {
  LabelContent,
  appliesTo,
  attributesById,
  resolveImage,
  resolveLines,
} from '../label-fields';
import { labelsPerPage, paginate } from '../label-layout';
import { LabelPrintState } from '../label-print-state';
import { LabelSheets } from '../label-sheets/label-sheets';
import { LabelService, Template } from '../label.service';
import { readNumber } from '../number-field';

const MAX_RESULTS = 20;
const MAX_COUNT = 500;
/** More labels would make the page slow and are most likely a typing error. */
const MAX_LABELS = 2000;

/** Prints labels for one or more entries on A4 sheets. */
@Component({
  selector: 'app-label-print',
  imports: [RouterLink, LabelSheets],
  templateUrl: './label-print.html',
})
export class LabelPrint implements OnInit {
  // Query parameters, e.g. ?eintrag=5&vorlage=2&anzahl=24&start=3. Invalid ones are ignored.
  readonly eintrag = input<string>();
  readonly vorlage = input<string>();
  readonly anzahl = input<string>();
  readonly start = input<string>();

  private readonly labels = inject(LabelService);
  private readonly schema = inject(SchemaService);
  private readonly entries = inject(EntryService);
  private readonly state = inject(LabelPrintState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly maxCount = MAX_COUNT;
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly templates = this.labels.templates;

  // --- Entries ---

  private readonly all = signal<ReadonlyMap<number, Summary>>(new Map());
  /** Complete entries of the selection; the list does not contain descriptions. */
  private readonly loaded = signal<ReadonlyMap<number, Entry>>(new Map());
  private readonly requested = new Set<number>();

  protected readonly query = signal('');
  protected readonly results = computed(() => {
    const query = this.query().trim();
    if (!query) return [];
    const selected = new Set(this.state.items().map((i) => i.entryId));
    const rest = [...this.all().values()].filter((e) => !selected.has(e.id));
    return fuzzyFilter(rest, query, searchText).slice(0, MAX_RESULTS);
  });

  /** Selected entries; fits is false when the template is not made for the type. */
  protected readonly rows = computed(() => {
    const template = this.template();
    return this.state.items().flatMap((item) => {
      const entry = this.all().get(item.entryId);
      if (!entry) return [];
      return [{ ...item, entry, fits: !template || appliesTo(template, entry.plantType.id) }];
    });
  });

  /** Number for "Anzahl für alle setzen". */
  protected readonly countForAll = signal(1);

  // --- Template and sheet ---

  protected readonly template = computed<Template | null>(() => {
    const templates = this.templates();
    return (
      templates.find((t) => t.id === this.state.templateId()) ??
      automaticTemplate(
        templates,
        this.state.items().flatMap((i) => this.all().get(i.entryId)?.plantType.id ?? []),
      )
    );
  });
  protected readonly format = computed(
    () => this.labels.formats().find((f) => f.id === this.template()?.sheetFormatId) ?? null,
  );

  protected readonly perPage = computed(() => {
    const f = this.format();
    return f ? labelsPerPage(f) : 1;
  });
  /** The remembered position, limited to the current sheet format. */
  protected readonly startPosition = computed(() => Math.min(this.state.start(), this.perPage()));
  protected readonly positions = computed(() =>
    Array.from({ length: this.perPage() }, (_, i) => i + 1),
  );

  // --- Sheets ---

  private readonly printable = computed(() => this.rows().filter((r) => r.fits));
  protected readonly labelCount = computed(() =>
    this.printable().reduce((sum, r) => sum + r.count, 0),
  );
  protected readonly tooMany = computed(() => this.labelCount() > MAX_LABELS);
  protected readonly tooManyText = `Höchstens ${formatNumber(MAX_LABELS)} Etiketten pro Druck. Bitte die Anzahl verringern.`;

  private readonly complete = computed(() =>
    this.printable().every((r) => this.loaded().has(r.entryId)),
  );

  protected readonly pages = computed<(LabelContent | null)[][]>(() => {
    const template = this.template();
    if (!template || this.tooMany() || !this.complete()) return [];
    const attributes = attributesById(this.schema.types());
    const labels = this.printable().flatMap((r) => {
      const content: LabelContent = {
        lines: resolveLines(template.fields, this.loaded().get(r.entryId)!, attributes),
        image: resolveImage(template.image, r.entry.coverUrl),
      };
      return new Array<LabelContent>(r.count).fill(content);
    });
    return paginate(labels, this.perPage(), this.startPosition());
  });

  protected readonly summary = computed(() => {
    const labels = this.labelCount();
    const pages = this.pages().length;
    return `${formatNumber(labels)} ${labels === 1 ? 'Etikett' : 'Etiketten'} auf ${formatNumber(pages)} ${pages === 1 ? 'Seite' : 'Seiten'}`;
  });

  constructor() {
    // Loads every selected entry once.
    effect(() => {
      for (const { entryId } of this.rows()) {
        if (this.requested.has(entryId)) continue;
        this.requested.add(entryId);
        this.entries.get(entryId).then(
          (e) => this.loaded.update((m) => new Map(m).set(entryId, e)),
          (err) => {
            // For example deleted meanwhile: without its data it cannot be printed.
            this.requested.delete(entryId);
            this.remove(entryId);
            this.error.set(errorMessage(err));
          },
        );
      }
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [list] = await Promise.all([
        this.entries.list(),
        this.labels.load(),
        this.schema.load(),
      ]);
      this.all.set(new Map(list.map((e) => [e.id, e])));
      // The remembered selection may contain entries that were deleted.
      this.state.items.update((items) => items.filter((i) => this.all().has(i.entryId)));
      this.applyParameters();
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Applies the query parameters on top of the remembered selection. */
  private applyParameters(): void {
    const entryId = positiveInt(this.eintrag());
    if (entryId !== null && this.all().has(entryId)) {
      // Opened for one entry: older selections must not be printed by accident.
      if (!this.state.items().some((i) => i.entryId === entryId)) {
        this.state.items.set([{ entryId, count: 1 }]);
        this.state.templateId.set(null);
      }
      const count = positiveInt(this.anzahl());
      if (count !== null && count <= MAX_COUNT) this.setCount(entryId, count);
    }

    const templateId = positiveInt(this.vorlage());
    if (templateId !== null && this.templates().some((t) => t.id === templateId)) {
      this.state.templateId.set(templateId);
    }

    const start = positiveInt(this.start());
    if (start !== null && start <= this.perPage()) this.state.start.set(start);
  }

  protected add(e: Summary): void {
    this.state.items.update((items) => [...items, { entryId: e.id, count: 1 }]);
    this.query.set('');
  }

  protected remove(entryId: number): void {
    this.state.items.update((items) => items.filter((i) => i.entryId !== entryId));
  }

  protected removeAll(): void {
    this.state.items.set([]);
  }

  private setCount(entryId: number, count: number): void {
    this.state.items.update((items) =>
      items.map((i) => (i.entryId === entryId ? { ...i, count } : i)),
    );
  }

  protected changeCount(entryId: number, previous: number, event: Event): void {
    this.setCount(entryId, this.readCount(event, previous));
  }

  protected changeCountForAll(event: Event): void {
    this.countForAll.set(this.readCount(event, this.countForAll()));
  }

  protected applyCountForAll(): void {
    const count = this.countForAll();
    this.state.items.update((items) => items.map((i) => ({ ...i, count })));
  }

  private readCount(event: Event, previous: number): number {
    return readNumber(event, { min: 1, max: MAX_COUNT, previous, integer: true });
  }

  protected chooseTemplate(id: string): void {
    this.state.templateId.set(Number(id));
  }

  protected setStart(position: number): void {
    this.state.start.set(position);
  }

  protected changeStart(event: Event): void {
    const limits = { min: 1, max: this.perPage(), previous: this.startPosition(), integer: true };
    this.setStart(readNumber(event, limits));
  }

  /** True while waiting for images before printing. */
  protected readonly preparing = signal(false);

  /** Opens the print dialog of the system once all images are loaded. */
  protected async print(): Promise<void> {
    if (!this.pages().length || this.preparing()) return;
    const page = this.host.nativeElement;
    // Images that are still loading would be missing on paper. Checked again after
    // waiting, because the selection may have changed. Broken images count as complete.
    const pending = () => [...page.querySelectorAll('img')].filter((img) => !img.complete);
    for (let images = pending(); images.length; images = pending()) {
      this.preparing.set(true);
      await Promise.all(images.map(settled));
    }
    this.preparing.set(false);
    // The user may have left the page or removed everything meanwhile.
    if (page.isConnected && this.pages().length) window.print();
  }
}

/**
 * The template to start with: the default if all entries have the same type,
 * otherwise the first one that fits all entries, then one that fits any.
 */
function automaticTemplate(
  templates: readonly Template[],
  typeIds: readonly number[],
): Template | null {
  const unique = [...new Set(typeIds)];
  const byDefault =
    unique.length === 1 && templates.find((t) => t.defaultForTypeIds.includes(unique[0]));
  return (
    byDefault ||
    (templates.find((t) => unique.every((id) => appliesTo(t, id))) ??
      templates.find((t) => unique.some((id) => appliesTo(t, id))) ??
      templates[0] ??
      null)
  );
}

/** Resolves when an image is loaded or has failed. */
function settled(img: HTMLImageElement): Promise<void> {
  return new Promise((resolve) => {
    img.addEventListener('load', () => resolve(), { once: true });
    img.addEventListener('error', () => resolve(), { once: true });
  });
}

/** Parses a query parameter; null if it is missing or not a positive integer. */
function positiveInt(text: string | undefined): number | null {
  return text && /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null;
}
