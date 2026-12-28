import { Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

/**
 * Floating notification stack in the bottom-right corner of the app window.
 * Rendered in App so notifications remain visible across page navigation.
 */
@Component({
  selector: 'app-toast-container',
  template: `
    @if (toasts().length) {
      <div
        aria-label="Meldungen"
        class="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 print:hidden"
      >
        @for (t of toasts(); track t.id) {
          <div
            role="status"
            aria-live="polite"
            (mouseenter)="toastService.pause(t.id)"
            (mouseleave)="toastService.resume(t.id)"
            class="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-stone-200 bg-white px-3.5 py-3 shadow-md"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              class="mt-0.5 h-4 w-4 shrink-0 text-green-700"
            >
              <path
                fill-rule="evenodd"
                d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
                clip-rule="evenodd"
              />
            </svg>
            <div class="min-w-0 flex-1">
              <p class="select-text text-sm font-medium text-stone-900">{{ t.title }}</p>
              @if (t.detail) {
                <p class="mt-0.5 select-text text-xs text-stone-500">{{ t.detail }}</p>
              }
            </div>
            <button
              type="button"
              aria-label="Meldung schließen"
              (click)="toastService.dismiss(t.id)"
              class="-mr-1 -mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-base leading-none text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              &times;
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class ToastContainer {
  protected readonly toastService = inject(ToastService);
  protected readonly toasts = this.toastService.toasts;
}
