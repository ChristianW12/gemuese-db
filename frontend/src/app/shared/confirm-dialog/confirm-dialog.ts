import { Component, ElementRef, input, output, viewChild } from '@angular/core';

/**
 * Confirmation dialog based on the native <dialog> element.
 * Usage: <app-confirm-dialog #dlg ... (confirmed)="delete()" /> and dlg.show().
 */
@Component({
  selector: 'app-confirm-dialog',
  template: `
    <dialog
      #dialog
      (close)="closed.emit()"
      class="m-auto w-full max-w-sm rounded-lg border border-stone-200 bg-white p-6 text-stone-900 shadow-lg backdrop:bg-stone-900/30"
    >
      <h2 class="text-base font-semibold">{{ title() }}</h2>
      <p class="mt-2 text-sm text-stone-600">{{ message() }}</p>
      <div class="mt-6 flex justify-end gap-2">
        <button
          type="button"
          (click)="dialog.close()"
          class="rounded-md px-3 py-1.5 text-sm text-stone-700 hover:bg-stone-100"
        >
          Abbrechen
        </button>
        <button
          type="button"
          (click)="confirm()"
          class="rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800"
        >
          {{ confirmLabel() }}
        </button>
      </div>
    </dialog>
  `,
})
export class ConfirmDialog {
  readonly title = input.required<string>();
  readonly message = input('');
  readonly confirmLabel = input('Löschen');

  readonly confirmed = output<void>();
  /** Emits after the dialog closed for any reason; after confirming, confirmed comes first. */
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** Opens the dialog as a modal; Escape or "Abbrechen" closes it. */
  show(): void {
    this.dialog().nativeElement.showModal();
  }

  protected confirm(): void {
    this.dialog().nativeElement.close();
    this.confirmed.emit();
  }
}
