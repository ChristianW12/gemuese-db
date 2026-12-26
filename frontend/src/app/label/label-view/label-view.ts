import { Component, computed, input } from '@angular/core';
import type { LabelContent } from '../label-fields';
import { LINE_HEIGHT, imageSize } from '../label-layout';
import { ImagePosition, ImageSettings } from '../label.service';

/**
 * A single label in its real size (mm). Used by the preview and for printing,
 * so both look the same. Content that does not fit is cut off at the edge.
 */
@Component({
  selector: 'app-label-view',
  template: `
    <div class="content" [class.image-right]="imageRight()" [class.image-top]="imageTop()">
      @if (content().image !== null) {
        <div
          class="image"
          [class.empty]="!content().image"
          [style.width.mm]="size()"
          [style.height.mm]="size()"
        >
          @if (content().image; as url) {
            <img [src]="url" alt="" decoding="sync" />
          }
        </div>
      }
      <div class="text">
        @for (line of content().lines; track $index) {
          <p
            [style.font-size.pt]="line.fontSize"
            [style.font-weight]="line.bold ? 700 : 400"
            [style.text-align]="line.align"
            [style.line-height]="lineHeight"
            [style.max-height.em]="line.maxLines * lineHeight"
            [style.-webkit-line-clamp]="line.maxLines"
          >
            {{ line.text }}
          </p>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      box-sizing: border-box;
      overflow: hidden;
      color: #000;
    }
    .content {
      display: flex;
      align-items: flex-start;
      gap: 2mm;
      height: 100%;
      overflow: hidden;
    }
    .image-right {
      flex-direction: row-reverse;
    }
    .image-top {
      flex-direction: column;
      align-items: center;
    }
    .image-top .text {
      width: 100%;
    }
    .image {
      flex: none;
    }
    /* Shows on screen that the space is reserved. Never printed. */
    .empty {
      outline: 0.2mm dashed #a8a29e; /* stone-400 */
      outline-offset: -0.2mm;
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .text {
      flex: 1;
      min-width: 0;
      max-height: 100%;
      overflow: hidden;
    }
    p {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      overflow: hidden;
      margin: 0;
      overflow-wrap: anywhere;
    }
    @media print {
      .empty {
        outline: none;
      }
    }
  `,
  host: {
    '[style.width.mm]': 'width()',
    '[style.height.mm]': 'height()',
    '[style.padding.mm]': 'padding()',
  },
})
export class LabelView {
  readonly content = input.required<LabelContent>();
  /** Outer size and inner margin in mm. */
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly padding = input(0);
  /** Position and size of the image; needed when the content has one. */
  readonly image = input<ImageSettings | null>(null);

  protected readonly imageRight = computed(
    () => this.image()?.position === ImagePosition.ImageRight,
  );
  protected readonly imageTop = computed(() => this.image()?.position === ImagePosition.ImageTop);
  protected readonly size = computed(() =>
    imageSize(
      this.image()?.size ?? 0,
      { labelWidth: this.width(), labelHeight: this.height() },
      this.padding(),
      this.image()?.position,
    ),
  );

  protected readonly lineHeight = LINE_HEIGHT;
}
