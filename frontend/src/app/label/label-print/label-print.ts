import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { searchText } from '../../entry/entry-list/entry-filter';
import { Entry, EntryService, Summary } from '../../entry/entry.service';
import { SchemaService } from '../../schema/schema.service';
import { delayedLoading } from '../../shared/delayed-loading';
import { errorMessage } from '../../shared/errors';
import { leaveField, refocus } from '../../shared/focus';
import { formatNumber } from '../../shared/format';
import { fuzzyFilter } from '../../shared/fuzzy';
import {
  LabelContent,
  SmallImageCandidate,
  appliesTo,
  attributesById,
  resolveImage,
  resolveLines,
  resolveSmallImages,
} from '../label-fields';
import { gridSize, labelsPerPage, paginate } from '../label-layout';
import { LabelPrintState, PrintItem } from '../label-print-state';
import { LabelSheets } from '../label-sheets/label-sheets';
import { ImagePosition, LabelService, SheetFormat, Template } from '../label.service';
import { readNumber } from '../number-field';

const MAX_RESULTS = 20;
const MAX_COUNT = 500;
/** More labels would make the page slow and are most likely a typing error. */
const MAX_LABELS = 2000;

interface ResolvedRow extends PrintItem {
  entry: Summary;
  matching: Template[];
  template: Template | null;
  smallCandidates: SmallImageCandidate[];
  selectedSmallIds: number[];
  showSmallPicker: boolean;
}

export interface PrintGroup {
  template: Template;
  format: SheetFormat;
  labelCount: number;
  pages: (LabelContent | null)[][];
}

/** Prints labels for one or more entries on A4 sheets, grouped by template. */
@Component({
  selector: 'app-label-print',
  imports: [RouterLink, LabelSheets],
  templateUrl: './label-print.html',
  host: {
    class:
      'flex min-h-0 flex-1 flex-col overflow-hidden print:block print:h-auto print:overflow-visible',
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class LabelPrint implements OnInit {
  // Query parameters, e.g. ?eintrag=1,3&vorlage=2&anzahl=24&start=3. Invalid ones are ignored.
  readonly eintrag = input<string>();
  readonly vorlage = input<string>();
  readonly anzahl = input<string>();
  readonly start = input<string>();

  private readonly labels = inject(LabelService);
  private readonly schema = inject(SchemaService);
  private readonly entries = inject(EntryService);
  private readonly state = inject(LabelPrintState);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  protected readonly maxCount = MAX_COUNT;
  protected readonly loading = signal(true);
  protected readonly showLoading = delayedLoading(this.loading);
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
    return fuzzyFilter([...this.all().values()], query, searchText).slice(0, MAX_RESULTS);
  });

  /** Selected rows with their matching templates, resolved template and small image info. */
  protected readonly rows = computed<ResolvedRow[]>(() => {
    const templates = this.templates();
    const preferredId = this.state.preferredTemplateId();
    const loadedMap = this.loaded();
    return this.state.items().flatMap((item) => {
      const entry = this.all().get(item.entryId);
      if (!entry) return [];
      const matching = templates.filter((t) => appliesTo(t, entry.plantType.id));
      const template = resolveTemplate(matching, item.templateId, preferredId, entry.plantType.id);
      const showSmallPicker = Boolean(
        template &&
        template.image.position !== ImagePosition.ImageNone &&
        template.image.smallCount > 0,
      );
      const full = loadedMap.get(item.entryId);
      const smallCandidates = (full?.images ?? []).filter((img) => !img.isCover);
      const selectedSmallIds = resolveSelectedIds(
        smallCandidates,
        item.imageIds,
        template?.image.smallCount ?? 0,
      );
      return [
        { ...item, entry, matching, template, smallCandidates, selectedSmallIds, showSmallPicker },
      ];
    });
  });

  /** Keys of rows whose small-image picker is currently expanded. */
  protected readonly expandedPickers = signal<ReadonlySet<number>>(new Set());

  /** Number for "Anzahl für alle setzen". */
  protected readonly countForAll = signal(1);
  /** Template chosen for "Vorlage für alle setzen". */
  protected readonly templateForAll = signal<number | null>(null);
  /** Hint after "Vorlage für alle setzen" if some entries did not match. */
  protected readonly templateForAllHint = signal('');

  // --- Groups and sheet ---

  private readonly printable = computed(() => this.rows().filter((r) => r.template !== null));

  protected readonly labelCount = computed(() =>
    this.printable().reduce((sum, r) => sum + r.count, 0),
  );
  protected readonly tooMany = computed(() => this.labelCount() > MAX_LABELS);
  protected readonly tooManyText = `Höchstens ${formatNumber(MAX_LABELS)} Etiketten pro Druck. Bitte die Anzahl verringern.`;

  private readonly complete = computed(() =>
    this.printable().every((r) => this.loaded().has(r.entryId)),
  );

  /** Printable rows grouped by template in order of first appearance. */
  private readonly rawGroups = computed(() => {
    const formats = new Map(this.labels.formats().map((f) => [f.id, f]));
    const byId = new Map<
      number,
      { template: Template; format: SheetFormat; rows: ResolvedRow[] }
    >();
    for (const r of this.printable()) {
      const tpl = r.template!;
      const format = formats.get(tpl.sheetFormatId);
      if (!format) continue;
      let group = byId.get(tpl.id);
      if (!group) {
        group = { template: tpl, format, rows: [] };
        byId.set(tpl.id, group);
      }
      group.rows.push(r);
    }
    return [...byId.values()];
  });

  protected readonly firstGroup = computed(() => this.rawGroups()[0] ?? null);
  protected readonly firstPerPage = computed(() => {
    const g = this.firstGroup();
    return g ? labelsPerPage(g.format) : 1;
  });
  protected readonly firstColumns = computed(() => {
    const g = this.firstGroup();
    return g ? gridSize(g.format).columns : 1;
  });
  /** The remembered position, limited to the first group's sheet format. */
  protected readonly startPosition = computed(() =>
    Math.min(this.state.start(), this.firstPerPage()),
  );
  protected readonly positions = computed(() =>
    Array.from({ length: this.firstPerPage() }, (_, i) => i + 1),
  );

  protected readonly groups = computed<PrintGroup[]>(() => {
    if (this.tooMany() || !this.complete()) return [];
    const attributes = attributesById(this.schema.types());
    return this.rawGroups().map((g, index) => {
      const labels = g.rows.flatMap((r) => {
        const full = this.loaded().get(r.entryId)!;
        const content: LabelContent = {
          lines: resolveLines(g.template.fields, full, attributes),
          image: resolveImage(g.template.image, r.entry.coverUrl),
          smallImages: resolveSmallImages(g.template.image, full.images ?? [], r.imageIds),
        };
        return new Array<LabelContent>(r.count).fill(content);
      });
      const startPos = index === 0 ? this.startPosition() : 1;
      const pages = paginate(labels, labelsPerPage(g.format), startPos);
      const labelCount = g.rows.reduce((sum, r) => sum + r.count, 0);
      return { template: g.template, format: g.format, labelCount, pages };
    });
  });

  protected readonly totalPages = computed(() =>
    this.groups().reduce((sum, g) => sum + g.pages.length, 0),
  );

  protected readonly summary = computed(() => {
    const labels = this.labelCount();
    const pages = this.totalPages();
    return `${formatNumber(labels)} ${labels === 1 ? 'Etikett' : 'Etiketten'} auf ${formatNumber(pages)} ${pages === 1 ? 'Seite' : 'Seiten'}`;
  });

  protected readonly differentFormats = computed(() => {
    const ids = new Set(this.groups().map((g) => g.format.id));
    return ids.size > 1;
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
            this.removeEntry(entryId);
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
      // Afterwards, because the parameters may change the preferred template.
      const firstTemplate = this.templates()[0]?.id ?? null;
      this.templateForAll.set(this.state.preferredTemplateId() ?? firstTemplate);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Applies query parameters and clears them from the URL afterwards. */
  private applyParameters(): void {
    const hasAnyParam = Boolean(this.eintrag() || this.vorlage() || this.anzahl() || this.start());
    const entryIds = parseIdList(this.eintrag()).filter((id) => this.all().has(id));
    const countParam = positiveInt(this.anzahl());
    const count = countParam !== null && countParam <= MAX_COUNT ? countParam : 1;
    const templateParam = positiveInt(this.vorlage());
    const validTemplateId =
      templateParam !== null && this.templates().some((t) => t.id === templateParam)
        ? templateParam
        : null;

    if (entryIds.length > 0) {
      // Always starts a fresh selection for the requested entries.
      this.state.start.set(1);
      this.state.preferredTemplateId.set(validTemplateId);
      const uniqueIds = [...new Set(entryIds)];
      const next: PrintItem[] = uniqueIds.map((entryId) => ({
        key: this.state.createKey(),
        entryId,
        count,
        templateId: this.fittingTemplateId(entryId, validTemplateId),
        imageIds: null,
      }));
      this.state.items.set(next);
    } else if (validTemplateId !== null) {
      // Without ?eintrag=, ?vorlage= acts like "Vorlage für alle setzen".
      this.setTemplateForAll(validTemplateId);
    }

    const startParam = positiveInt(this.start());
    if (startParam !== null && startParam <= this.firstPerPage()) {
      this.state.start.set(startParam);
    }

    if (hasAnyParam) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });
    }
  }

  private fittingTemplateId(entryId: number, templateId: number | null): number | null {
    if (templateId === null) return null;
    const entry = this.all().get(entryId);
    const tpl = this.templates().find((t) => t.id === templateId);
    return entry && tpl && appliesTo(tpl, entry.plantType.id) ? templateId : null;
  }

  protected add(e: Summary): void {
    const matching = this.templates().filter((t) => appliesTo(t, e.plantType.id));
    const resolved = resolveTemplate(
      matching,
      null,
      this.state.preferredTemplateId(),
      e.plantType.id,
    );
    const existing = this.rows().find(
      (r) => r.entryId === e.id && (r.template?.id ?? null) === (resolved?.id ?? null),
    );
    if (existing) {
      this.setCount(existing.key, Math.min(MAX_COUNT, existing.count + 1));
    } else {
      this.state.items.update((items) => [
        ...items,
        {
          key: this.state.createKey(),
          entryId: e.id,
          count: 1,
          templateId: resolved?.id ?? null,
          imageIds: null,
        },
      ]);
    }
    this.query.set('');
  }

  protected remove(key: number): void {
    this.state.items.update((items) => items.filter((i) => i.key !== key));
  }

  private removeEntry(entryId: number): void {
    this.state.items.update((items) => items.filter((i) => i.entryId !== entryId));
  }

  protected removeAll(): void {
    this.state.items.set([]);
    this.templateForAllHint.set('');
  }

  private setCount(key: number, count: number): void {
    this.state.items.update((items) => items.map((i) => (i.key === key ? { ...i, count } : i)));
  }

  protected changeCount(key: number, previous: number, event: Event): void {
    this.setCount(key, this.readCount(event, previous));
  }

  protected changeCountForAll(event: Event): void {
    this.countForAll.set(this.readCount(event, this.countForAll()));
  }

  protected applyCountForAll(): void {
    const count = this.countForAll();
    this.state.items.update((items) => items.map((i) => ({ ...i, count })));
  }

  protected changeRowTemplate(key: number, value: string): void {
    const id = Number(value);
    this.state.items.update((items) =>
      items.map((i) => (i.key === key ? { ...i, templateId: id } : i)),
    );
  }

  protected toggleSmallPicker(key: number): void {
    this.expandedPickers.update((set) => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  protected toggleSmallImage(row: ResolvedRow, imageId: number): void {
    const limit = row.template?.image.smallCount ?? 0;
    // The visible selection, so no image hidden by the template's limit moves up.
    const current = row.selectedSmallIds;
    let next: number[];
    if (current.includes(imageId)) {
      next = current.filter((id) => id !== imageId);
    } else {
      if (current.length >= limit) return;
      next = [...current, imageId];
    }
    this.state.items.update((items) =>
      items.map((i) => (i.key === row.key ? { ...i, imageIds: next } : i)),
    );
  }

  protected resetSmallImages(key: number): void {
    this.state.items.update((items) =>
      items.map((i) => (i.key === key ? { ...i, imageIds: null } : i)),
    );
  }

  protected smallPosition(row: ResolvedRow, imageId: number): number {
    return row.selectedSmallIds.indexOf(imageId) + 1;
  }

  protected isSmallDisabled(row: ResolvedRow, imageId: number): boolean {
    if (row.selectedSmallIds.includes(imageId)) return false;
    return row.selectedSmallIds.length >= (row.template?.image.smallCount ?? 0);
  }

  protected applyTemplateForAll(): void {
    const id = this.templateForAll();
    if (id === null) return;
    this.setTemplateForAll(id);
  }

  private setTemplateForAll(templateId: number): void {
    const tpl = this.templates().find((t) => t.id === templateId);
    if (!tpl) return;
    this.state.preferredTemplateId.set(templateId);
    let skipped = 0;
    this.state.items.update((items) =>
      items.map((i) => {
        const entry = this.all().get(i.entryId);
        if (entry && appliesTo(tpl, entry.plantType.id)) {
          return { ...i, templateId };
        }
        skipped++;
        return i;
      }),
    );
    this.templateForAllHint.set(
      skipped === 0
        ? ''
        : `Bei ${formatNumber(skipped)} ${skipped === 1 ? 'Eintrag' : 'Einträgen'} gilt diese Vorlage nicht; die bisherige bleibt erhalten.`,
    );
  }

  private readCount(event: Event, previous: number): number {
    return readNumber(event, { min: 1, max: MAX_COUNT, previous, integer: true });
  }

  protected setStart(position: number): void {
    this.state.start.set(position);
  }

  protected changeStart(event: Event): void {
    const limits = {
      min: 1,
      max: this.firstPerPage(),
      previous: this.startPosition(),
      integer: true,
    };
    this.setStart(readNumber(event, limits));
  }

  protected groupSummary(g: PrintGroup): string {
    const labels = `${formatNumber(g.labelCount)} ${g.labelCount === 1 ? 'Etikett' : 'Etiketten'}`;
    const pages = `${formatNumber(g.pages.length)} ${g.pages.length === 1 ? 'Seite' : 'Seiten'}`;
    return `${g.template.name}: ${labels}, ${pages}`;
  }

  /** True while waiting for images before printing. */
  protected readonly preparing = signal(false);

  /** Ctrl+F / Ctrl+K focuses the entry search field; Ctrl+P starts label printing. */
  protected async onKeydown(event: KeyboardEvent): Promise<void> {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'f' || key === 'k') {
      const input = this.searchInput()?.nativeElement;
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    } else if (key === 'p') {
      event.preventDefault();
      // Number fields take over the typed text only when they are left. The sheets
      // show it after the next rendering, and only then may they be printed.
      const field = leaveField();
      await new Promise<void>((resolve) =>
        afterNextRender(() => resolve(), { injector: this.injector }),
      );
      await this.print();
      refocus(field);
    }
  }

  protected clearSearch(): void {
    this.query.set('');
    this.searchInput()?.nativeElement.focus();
  }

  /** Opens the print dialog of the system once all images on the label sheets are loaded. */
  protected async print(): Promise<void> {
    if (!this.groups().length || this.preparing()) return;
    const page = this.host.nativeElement;
    // Only wait for images inside app-label-sheets so lazy thumbnails in the picker never block printing.
    const pending = () =>
      [...page.querySelectorAll<HTMLImageElement>('app-label-sheets img')].filter(
        (img) => !img.complete,
      );
    for (let images = pending(); images.length; images = pending()) {
      this.preparing.set(true);
      await Promise.all(images.map(settled));
    }
    this.preparing.set(false);
    // The user may have left the page or removed everything meanwhile.
    if (page.isConnected && this.groups().length) window.print();
  }
}

/**
 * Picks the template for one entry: explicit choice if valid, then preferred
 * template, then default of the entry's type, then the first fitting template.
 */
function resolveTemplate(
  matching: readonly Template[],
  explicitId: number | null,
  preferredId: number | null,
  typeId: number,
): Template | null {
  if (!matching.length) return null;
  if (explicitId !== null) {
    const explicit = matching.find((t) => t.id === explicitId);
    if (explicit) return explicit;
  }
  if (preferredId !== null) {
    const preferred = matching.find((t) => t.id === preferredId);
    if (preferred) return preferred;
  }
  return matching.find((t) => t.defaultForTypeIds.includes(typeId)) ?? matching[0];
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

/** Parses a comma-separated list of positive integers (e.g. "1,3"). */
function parseIdList(text: string | undefined): number[] {
  if (!text) return [];
  return text
    .split(',')
    .map((part) => positiveInt(part.trim()))
    .filter((n): n is number => n !== null);
}

/** Returns the effective selected image IDs for a row, capped to limit. */
function resolveSelectedIds(
  candidates: readonly SmallImageCandidate[],
  imageIds: readonly number[] | null,
  limit: number,
): number[] {
  if (limit <= 0) return [];
  const chosen =
    imageIds === null
      ? candidates.map((c) => c.id)
      : imageIds.filter((id) => candidates.some((c) => c.id === id));
  return chosen.slice(0, limit);
}
