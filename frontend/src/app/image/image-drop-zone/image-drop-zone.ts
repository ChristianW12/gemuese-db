import { Component, DestroyRef, inject, input, output } from '@angular/core';
import { ImageService } from '../image.service';

/**
 * Area where images can be dropped from the file explorer, or picked with a button.
 * Emits the file paths; the parent decides what to do with them.
 *
 * The data-file-drop-target attribute tells Wails that dropping is allowed here.
 * While files are dragged over it, Wails adds the class "file-drop-target-active".
 */
@Component({
  selector: 'app-image-drop-zone',
  template: `
    <div
      data-file-drop-target
      id="image-drop-zone"
      class="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-stone-300 bg-white px-6 py-8 text-center text-sm text-stone-500 transition-colors [&.file-drop-target-active]:border-green-700 [&.file-drop-target-active]:bg-green-50 [&.file-drop-target-active]:text-green-800"
    >
      @if (busy()) {
        <span>Bilder werden importiert ...</span>
      } @else {
        <span>Bilder hierher ziehen</span>
        <span class="text-xs text-stone-400">oder</span>
        <button
          type="button"
          (click)="pick()"
          class="rounded-md border border-stone-300 bg-white px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-50"
        >
          Dateien auswählen
        </button>
        <span class="text-xs text-stone-400">JPG, PNG, WebP oder GIF, höchstens 25 MB</span>
      }
    </div>
  `,
})
export class ImageDropZone {
  /** Shows a progress text instead of the instructions while the parent imports. */
  readonly busy = input(false);

  /** Paths of the dropped or picked files. */
  readonly files = output<string[]>();

  private readonly images = inject(ImageService);

  constructor() {
    // Listen for drops while this component exists and stop listening afterwards.
    const stop = this.images.onFilesDropped((paths) => {
      if (paths.length && !this.busy()) this.files.emit(paths);
    });
    inject(DestroyRef).onDestroy(stop);
  }

  protected async pick(): Promise<void> {
    const paths = await this.images.pickFiles();
    if (paths.length) this.files.emit(paths);
  }
}
