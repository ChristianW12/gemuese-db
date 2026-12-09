import { Injectable } from '@angular/core';
import { Dialogs, Events } from '@wailsio/runtime';
import { Service as ImageApi } from '../../../bindings/gemuese-db/internal/image';
import type { Image } from '../../../bindings/gemuese-db/internal/image';
// Registers the typed "files-dropped" event with the runtime.
import '../../../bindings/events';

export type { Image };

/** Result of an import; unlike the generated type, both lists are never null. */
export interface ImportResult {
  images: Image[];
  errors: string[];
}

/** Name of the event main.go emits when files are dropped onto the window. */
const FILES_DROPPED = 'files-dropped';

/** Importing and discarding images. */
@Injectable({ providedIn: 'root' })
export class ImageService {
  /** Copies the files into the app's images folder. Failed files are listed in errors. */
  async import(paths: string[]): Promise<ImportResult> {
    const res = await ImageApi.Import(paths);
    return { images: res.images ?? [], errors: res.errors ?? [] };
  }

  /** Removes images that were imported but whose entry was never saved. */
  discard(ids: number[]): Promise<void> {
    return ids.length ? ImageApi.Discard(ids) : Promise.resolve();
  }

  /**
   * Calls handler with the file paths whenever files are dropped onto a drop target.
   * Returns a function that stops listening; call it when the component is destroyed.
   */
  onFilesDropped(handler: (paths: string[]) => void): () => void {
    return Events.On(FILES_DROPPED, (event) => handler(event.data ?? []));
  }

  /** Opens the system file picker for images and returns the chosen paths. */
  async pickFiles(): Promise<string[]> {
    const result = await Dialogs.OpenFile({
      Title: 'Bilder auswählen',
      CanChooseFiles: true,
      AllowsMultipleSelection: true,
      Filters: [{ DisplayName: 'Bilder', Pattern: '*.jpg;*.jpeg;*.png;*.webp;*.gif' }],
    });
    // Cancelling returns an empty value.
    return (result ?? []).filter((p) => !!p);
  }
}
