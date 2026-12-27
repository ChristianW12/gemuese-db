import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Image, ImageService } from '../../image/image.service';
import { ImageDropZone } from '../../image/image-drop-zone/image-drop-zone';
import { Attribute, FieldType, SchemaService } from '../../schema/schema.service';
import { Combobox, ComboboxItem } from '../../shared/combobox/combobox';
import { errorMessage } from '../../shared/errors';
import { MonthPicker } from '../../shared/month-picker/month-picker';
import { Suggestion, SuggestInput } from '../../shared/suggest-input/suggest-input';
import { EntryService, Input } from '../entry.service';
import {
  emptyFormValues,
  FormValues,
  hasFilledValues,
  selectItems,
  suggestionKey,
  toValueInputs,
  valuesFromEntry,
  valueSuggestions,
} from './attribute-values';

/**
 * Form for creating and editing an entry.
 * Route "eintraege/neu" creates, "eintraege/:id/bearbeiten" edits.
 *
 * The fields below the type depend on the columns defined for the chosen type.
 *
 * Images are imported immediately when dropped, but only linked to the entry on save.
 * Images imported in this form that were never saved are discarded when the form is left.
 */
@Component({
  selector: 'app-entry-form',
  imports: [RouterLink, Combobox, ImageDropZone, MonthPicker, SuggestInput],
  templateUrl: './entry-form.html',
})
export class EntryForm implements OnInit {
  /** Route parameter :id, bound via withComponentInputBinding(); undefined for a new entry. */
  readonly id = input<string>();

  private readonly entries = inject(EntryService);
  private readonly images = inject(ImageService);
  private readonly schema = inject(SchemaService);
  private readonly router = inject(Router);

  protected readonly FieldType = FieldType;

  /** Types offered in the type combobox. */
  protected readonly typeItems = computed<ComboboxItem[]>(() =>
    this.schema.types().map((t) => ({ id: t.id, name: t.name })),
  );

  // Form fields
  protected readonly name = signal('');
  protected readonly number = signal('');
  protected readonly description = signal('');
  protected readonly plantType = signal<ComboboxItem | null>(null);
  /** Whether the entry is currently available; new entries start as available. */
  protected readonly available = signal(true);
  protected readonly values = signal<FormValues>(emptyFormValues());
  protected readonly imageList = signal<Image[]>([]);
  protected readonly coverId = signal<number | null>(null);

  // UI state
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly importing = signal(false);
  protected readonly error = signal('');
  protected readonly importErrors = signal<string[]>([]);
  protected readonly nameTouched = signal(false);
  protected readonly typeTouched = signal(false);

  protected readonly isEdit = computed(() => this.id() !== undefined);
  protected readonly nameMissing = computed(() => this.name().trim() === '');
  protected readonly typeMissing = computed(() => this.plantType() === null);

  /** Columns of the chosen type in their order. */
  protected readonly attributes = computed<Attribute[]>(() => {
    const id = this.plantType()?.id;
    return this.schema.types().find((t) => t.id === id)?.attributes ?? [];
  });

  /** Options of the select fields by column id, including those of other types. */
  protected readonly optionItems = computed(() => {
    const byId: Record<number, ComboboxItem[]> = {};
    for (const a of this.attributes()) {
      if (a.fieldType === FieldType.FieldSelect) byId[a.id] = selectItems(this.schema.types(), a);
    }
    return byId;
  });

  /** Values already used in text and number columns of all entries. */
  private readonly storedValues = signal<Map<string, Suggestion[]>>(new Map());

  /** Suggestions of the text and number fields by column id. */
  protected readonly textSuggestions = computed(() => {
    const byId: Record<number, Suggestion[]> = {};
    for (const a of this.attributes()) {
      byId[a.id] = this.storedValues().get(suggestionKey(a)) ?? [];
    }
    return byId;
  });

  /** Type of the saved entry, to warn before its values are dropped on a type change. */
  private readonly original = signal<{ id: number; name: string; hasValues: boolean } | null>(null);
  protected readonly typeChangeWarning = computed(() => {
    const o = this.original();
    const current = this.plantType();
    if (!o || !o.hasValues || !current || current.id === o.id) return null;
    return `Beim Wechsel der Art werden die bisherigen Attributwerte von „${o.name}“ beim Speichern entfernt.`;
  });

  /** IDs of images imported in this form that are not saved yet. */
  private readonly unsavedImageIds = new Set<number>();

  constructor() {
    // Leaving the form without saving: remove the images imported here.
    inject(DestroyRef).onDestroy(() => {
      void this.images.discard([...this.unsavedImageIds]);
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [list] = await Promise.all([this.entries.list(), this.schema.load()]);
      this.storedValues.set(valueSuggestions(list));

      const id = this.id();
      if (id !== undefined) {
        const e = await this.entries.get(Number(id));
        this.name.set(e.name);
        this.number.set(e.number);
        this.description.set(e.description);
        this.plantType.set({ id: e.plantType.id, name: e.plantType.name });
        this.available.set(e.available);
        this.values.set(valuesFromEntry(e));
        this.original.set({ ...e.plantType, hasValues: hasFilledValues(e) });
        this.imageList.set(e.images ?? []);
        this.coverId.set(e.images?.find((img) => img.isCover)?.id ?? null);
      }
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Creates a type typed into the type combobox and selects it. */
  protected async createType(name: string): Promise<void> {
    try {
      const t = await this.schema.createType(name);
      this.plantType.set({ id: t.id, name: t.name });
    } catch (err) {
      this.error.set(errorMessage(err));
    }
  }

  /** Creates a value typed into a select field and selects it. Returns false on failure. */
  protected async createOption(attributeId: number, name: string): Promise<boolean> {
    try {
      const o = await this.schema.createOption(attributeId, name);
      this.setOption(attributeId, { id: o.id, name: o.name });
      return true;
    } catch (err) {
      this.error.set(errorMessage(err));
      return false;
    }
  }

  /** Selects an option. One of another type (negative id) is created in this column first. */
  protected async chooseOption(attributeId: number, item: ComboboxItem | null): Promise<void> {
    const previous = this.values().options[attributeId] ?? null;
    this.setOption(attributeId, item);
    if (!item || item.id > 0) return;
    if (!(await this.createOption(attributeId, item.name))) this.setOption(attributeId, previous);
  }

  private setOption(attributeId: number, item: ComboboxItem | null): void {
    this.values.update((v) => ({ ...v, options: { ...v.options, [attributeId]: item } }));
  }

  protected setText(attributeId: number, text: string): void {
    this.values.update((v) => ({ ...v, text: { ...v.text, [attributeId]: text } }));
  }

  /** Imports dropped or picked files and shows them as previews. */
  protected async importFiles(paths: string[]): Promise<void> {
    this.importing.set(true);
    this.importErrors.set([]);
    try {
      const result = await this.images.import(paths);
      result.images.forEach((img) => this.unsavedImageIds.add(img.id));
      this.imageList.update((list) => [...list, ...result.images]);
      // The first image of an entry becomes the cover automatically.
      if (this.coverId() === null && this.imageList().length > 0) {
        this.coverId.set(this.imageList()[0].id);
      }
      this.importErrors.set(result.errors);
    } catch (err) {
      this.importErrors.set([errorMessage(err)]);
    } finally {
      this.importing.set(false);
    }
  }

  protected removeImage(img: Image): void {
    this.imageList.update((list) => list.filter((i) => i.id !== img.id));
    if (this.coverId() === img.id) {
      this.coverId.set(this.imageList()[0]?.id ?? null);
    }
    // Images of an already saved entry are deleted by the backend on save.
    // Freshly imported ones can be discarded right away.
    if (this.unsavedImageIds.delete(img.id)) {
      void this.images.discard([img.id]);
    }
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.nameTouched.set(true);
    this.typeTouched.set(true);
    const type = this.plantType();
    if (this.nameMissing() || !type || this.saving()) return;

    const input: Input = {
      name: this.name(),
      number: this.number(),
      description: this.description(),
      plantTypeId: type.id,
      available: this.available(),
      values: toValueInputs(this.attributes(), this.values()),
      imageIds: this.imageList().map((img) => img.id),
      coverImageId: this.coverId(),
    };

    this.saving.set(true);
    this.error.set('');
    try {
      const id = this.id();
      const saved =
        id === undefined
          ? await this.entries.create(input)
          : await this.entries.update(Number(id), input);
      // The images now belong to the entry and must not be discarded anymore.
      this.unsavedImageIds.clear();
      await this.router.navigate(['/eintraege', saved.id]);
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Where "Abbrechen" leads: back to the entry when editing, otherwise to the list. */
  protected cancelLink(): string[] {
    const id = this.id();
    return id === undefined ? ['/eintraege'] : ['/eintraege', id];
  }
}
