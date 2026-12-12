import { Component, input } from '@angular/core';

/** Green check for available, red cross for not available. */
@Component({
  selector: 'app-availability-icon',
  host: { class: 'inline-flex' },
  template: `
    @if (available()) {
      <svg
        role="img"
        aria-label="Verfügbar"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="2.25"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-5 w-5 text-green-700"
      >
        <title>Verfügbar</title>
        <path d="M4.5 10.5l3.5 3.5 7.5-8" />
      </svg>
    } @else {
      <svg
        role="img"
        aria-label="Nicht verfügbar"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="2.25"
        stroke-linecap="round"
        class="h-5 w-5 text-red-600"
      >
        <title>Nicht verfügbar</title>
        <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
      </svg>
    }
  `,
})
export class AvailabilityIcon {
  readonly available = input.required<boolean>();
}
