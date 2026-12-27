import { Component, computed, input } from '@angular/core';
import type { LabelContent } from '../label-fields';
import { SheetGrid, cutLines, labelPosition, labelsPerPage } from '../label-layout';
import { LabelView } from '../label-view/label-view';
import type { ImageSettings } from '../label.service';

/**
 * A4 sheets with labels in their grid. On screen the sheets are scaled down;
 * when printing they get their real size and every sheet fills one page.
 */
@Component({
  selector: 'app-label-sheets',
  imports: [LabelView],
  template: `
    @for (page of pages(); track $index) {
      <!-- The frame takes the scaled size on screen, because transform does not change the layout -->
      <div
        class="label-frame"
        [style.--label-scale]="scale()"
        [attr.aria-label]="'Seite ' + ($index + 1) + ' von ' + pages().length"
        role="img"
      >
        <div class="label-page">
          @for (label of cells(page); track $index) {
            <div
              class="label-cell"
              [class.outline]="outline()"
              [style.left.mm]="label.left"
              [style.top.mm]="label.top"
              [style.width.mm]="grid().labelWidth"
              [style.height.mm]="grid().labelHeight"
            >
              @if (label.content; as content) {
                <app-label-view
                  [content]="content"
                  [image]="image()"
                  [width]="grid().labelWidth"
                  [height]="grid().labelHeight"
                  [padding]="padding()"
                />
              }
            </div>
          }
          @if (grid().cutMarks) {
            @for (x of cuts().x; track x) {
              <div
                class="cut-x"
                [style.left.mm]="x"
                [style.top.mm]="cuts().y[0]"
                [style.height.mm]="cuts().y[cuts().y.length - 1] - cuts().y[0]"
              ></div>
            }
            @for (y of cuts().y; track y) {
              <div
                class="cut-y"
                [style.top.mm]="y"
                [style.left.mm]="cuts().x[0]"
                [style.width.mm]="cuts().x[cuts().x.length - 1] - cuts().x[0]"
              ></div>
            }
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
    }
    .label-frame {
      flex: none;
      width: calc(210mm * var(--label-scale));
      height: calc(297mm * var(--label-scale));
      overflow: hidden;
      background: #fff;
      box-shadow: 0 0 0 1px #d6d3d1; /* stone-300 */
    }
    .label-page {
      position: relative;
      width: 210mm;
      height: 297mm;
      overflow: hidden;
      transform: scale(var(--label-scale));
      transform-origin: 0 0;
    }
    .label-cell {
      position: absolute;
      overflow: hidden;
    }
    .outline {
      outline: 0.3mm dashed #d6d3d1;
      outline-offset: -0.15mm;
    }
    /* Borders instead of backgrounds: browsers do not print backgrounds by default. */
    .cut-x,
    .cut-y {
      position: absolute;
      border: 0 solid #a8a29e; /* stone-400 */
    }
    .cut-x {
      border-left-width: 0.2mm;
    }
    .cut-y {
      border-top-width: 0.2mm;
    }

    @media print {
      /* Page breaks only work in normal block flow, not inside flex. */
      :host {
        display: block;
      }
      .label-frame {
        width: 210mm;
        height: 297mm;
        box-shadow: none;
        break-after: page;
        break-inside: avoid;
      }
      /* Otherwise an empty page follows the last sheet. */
      .label-frame:last-child {
        break-after: auto;
      }
      .label-page {
        transform: none;
      }
      .outline {
        outline: none;
      }
    }
  `,
})
export class LabelSheets {
  readonly grid = input.required<SheetGrid>();
  /** Content per label position for every sheet; null leaves the position empty. */
  readonly pages = input.required<readonly (readonly (LabelContent | null)[])[]>();
  readonly padding = input(0);
  /** Position and size of the cover image. */
  readonly image = input<ImageSettings | null>(null);
  /** Size on screen; 1 is the real size. */
  readonly scale = input(0.4);
  /** Shows the label edges on screen. They are never printed. */
  readonly outline = input(true);

  protected readonly cuts = computed(() => cutLines(this.grid()));

  /** All positions of a sheet; the last sheet may have fewer labels than positions. */
  protected cells(page: readonly (LabelContent | null)[]) {
    const grid = this.grid();
    return Array.from({ length: labelsPerPage(grid) }, (_, i) => ({
      content: page[i] ?? null,
      ...labelPosition(grid, i),
    }));
  }
}
