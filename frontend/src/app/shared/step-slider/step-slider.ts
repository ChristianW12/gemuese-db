import { Component, computed, input, model } from '@angular/core';

/**
 * Slider with a fixed number of stops, e.g. 3. A round track fills up to the
 * thumb and small dots mark the stops. It wraps a native range input, so
 * keyboard control and screen readers work as usual.
 */
@Component({
  selector: 'app-step-slider',
  host: { class: 'block' },
  template: `
    <!-- The track (1.5rem) is a bit lower than the thumb (1.75rem), so the thumb covers its ends -->
    <div class="relative h-6 rounded-full bg-stone-200">
      <!-- Filled part, up to the centre of the thumb; on the first stop nothing is filled -->
      <div
        class="absolute inset-y-0 left-0 rounded-full bg-green-700"
        [style.width]="index() === 0 ? '0' : position(index())"
      ></div>
      <!-- Dots at the stops; the one under the thumb is hidden by it -->
      @for (stop of stops(); track stop) {
        <span
          class="absolute top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full"
          [class]="stop <= index() ? 'bg-green-100' : 'bg-stone-400'"
          [style.left]="position(stop)"
        ></span>
      }
      <input
        type="range"
        min="0"
        step="1"
        [max]="stopCount() - 1"
        [attr.aria-label]="label()"
        [attr.aria-valuetext]="valueText()"
        [value]="index()"
        (input)="index.set($any($event.target).valueAsNumber)"
        class="absolute inset-x-0 -top-0.5 h-7 w-full cursor-pointer"
      />
    </div>
  `,
  styles: `
    /* The native track is invisible; the thumb is a white circle (1.75rem). */
    input[type='range'] {
      appearance: none;
      background: transparent;
      margin: 0;
    }
    input[type='range']:focus {
      outline: none;
    }
    input[type='range']::-webkit-slider-runnable-track {
      height: 1.75rem;
      background: transparent;
    }
    input[type='range']::-moz-range-track {
      height: 1.75rem;
      background: transparent;
    }
    input[type='range']::-webkit-slider-thumb {
      appearance: none;
      width: 1.75rem;
      height: 1.75rem;
      border-radius: 9999px;
      border: 1px solid #d6d3d1;
      background: #fff;
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
    }
    input[type='range']::-moz-range-thumb {
      width: 1.75rem;
      height: 1.75rem;
      box-sizing: border-box;
      border-radius: 9999px;
      border: 1px solid #d6d3d1;
      background: #fff;
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
    }
    /* Keyboard focus: a soft green halo instead of a hard outline. */
    input[type='range']:focus-visible::-webkit-slider-thumb {
      box-shadow:
        0 1px 3px rgb(0 0 0 / 0.25),
        0 0 0 3px rgb(21 128 61 / 0.35);
    }
    input[type='range']:focus-visible::-moz-range-thumb {
      box-shadow:
        0 1px 3px rgb(0 0 0 / 0.25),
        0 0 0 3px rgb(21 128 61 / 0.35);
    }
  `,
})
export class StepSlider {
  /** Accessible name of the slider. */
  readonly label = input.required<string>();
  /** Spoken value, e.g. "Verfügbar". */
  readonly valueText = input<string>();
  readonly stopCount = input.required<number>();
  /** Selected stop, 0 to stopCount - 1. */
  readonly index = model.required<number>();

  protected readonly stops = computed(() => Array.from({ length: this.stopCount() }, (_, i) => i));

  /**
   * Horizontal position of a stop. The thumb centre travels from half a thumb
   * (0.875rem) to half a thumb before the end, so the dots use the same range.
   */
  protected position(stop: number): string {
    const fraction = this.stopCount() > 1 ? stop / (this.stopCount() - 1) : 0;
    return `calc(0.875rem + (100% - 1.75rem) * ${fraction})`;
  }
}
