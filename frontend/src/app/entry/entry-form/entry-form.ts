import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CatalogService, Item, Kind } from '../../catalog/catalog.service';
import { Image, ImageService } from '../../image/image.service';
import { ImageDropZone } from '../../image/image-drop-zone/image-drop-zone';
import { Combobox } from '../../shared/combobox/combobox';
import { errorMessage } from '../../shared/errors';
import { EntryService, Input } from '../entry.service';

/**
 * Form for creating and editing an entry.
 * Route "eintraege/neu" creates, "eintraege/:id/bearbeiten" edits.
 *
 * Images are imported immediately when dropped, but only linked to the entry on save.
 * Images imported in this form that were never saved are discarded when the form is left.
 */
@Component({
  selector: 'app-entry-form',
  imports: [RouterLink, Combobox, ImageDropZone],
  templateUrl: './entry-form.html',
})
export class EntryForm implements OnInit {
  /** Route parameter :id, bound via withComponentInputBinding(); undefined for a new entry. */
  readonly id = input<string>();

  private readonly entries = inject(EntryService);
  private readonly images = inject(ImageService);
  private readonly catalogService = inject(CatalogService);
  private readonly router = inject(Router);

  protected readonly Kind = Kind;
  protected readonly catalog = this.catalogService.catalog;

  // Form fields
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly variety = signal<Item | null>(null);
  protected readonly genus = signal<Item | null>(null);
  protected readonly color = signal<Item | null>(null);
  protected readonly imageList = signal<Image[]>([]);
  protected readonly coverId = signal<number | null>(null);

  // UI state
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly importing = signal(false);
  protected readonly error = signal('');
  protected readonly importErrors = signal<string[]>([]);
  protected readonly nameTouched = signal(false);

  protected readonly isEdit = computed(() => this.id() !== undefined);
  protected readonly nameMissing = computed(() => this.name().trim() === '');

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
      await this.catalogService.load();

      const id = this.id();
      if (id !== undefined) {
        const e = await this.entries.get(Number(id));
        this.name.set(e.name);
        this.description.set(e.description);
        this.variety.set(e.variety);
        this.genus.set(e.genus);
        this.color.set(e.color);
        this.imageList.set(e.images ?? []);
        this.coverId.set(e.images?.find((img) => img.isCover)?.id ?? null);
      }
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  /** Creates a new variety, genus or color typed into a combobox and selects it. */
  protected async createCatalogItem(kind: Kind, name: string): Promise<void> {
    try {
      const item = await this.catalogService.create(kind, name);
      const field =
        kind === Kind.KindVariety
          ? this.variety
          : kind === Kind.KindGenus
            ? this.genus
            : this.color;
      field.set(item);
    } catch (err) {
      this.error.set(errorMessage(err));
    }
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
    if (this.nameMissing() || this.saving()) return;

    const input: Input = {
      name: this.name(),
      description: this.description(),
      varietyId: this.variety()?.id ?? null,
      genusId: this.genus()?.id ?? null,
      colorId: this.color()?.id ?? null,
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
