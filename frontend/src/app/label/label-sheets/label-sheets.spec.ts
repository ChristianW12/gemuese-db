import { TestBed } from '@angular/core/testing';
import { LabelContent } from '../label-fields';
import { labelsPerPage, paginate } from '../label-layout';
import { ImagePosition, SheetFormat } from '../label.service';
import { testFormats } from '../label.test-data';
import { LabelSheets } from './label-sheets';

const label = (
  text: string,
  image: string | null = null,
  smallImages: readonly string[] = [],
): LabelContent => ({
  lines: [{ text, fontSize: 9, bold: false, align: 'left', maxLines: 1 }],
  image,
  smallImages,
});

describe('LabelSheets', () => {
  function render(grid: SheetFormat, count: number, start = 1) {
    const labels = Array.from({ length: count }, (_, i) => label(`Etikett ${i + 1}`));
    const fixture = TestBed.createComponent(LabelSheets);
    fixture.componentRef.setInput('grid', grid);
    fixture.componentRef.setInput('pages', paginate(labels, labelsPerPage(grid), start));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('places the labels in the grid and continues on the next sheet', () => {
    const el = render(testFormats[0], 24, 2);
    const pages = [...el.querySelectorAll('.label-page')];
    expect(pages.map((p) => p.querySelectorAll('app-label-view').length)).toEqual([23, 1]);

    // Position 1 is skipped, so the first label is in the second column.
    const first = pages[0].querySelector('app-label-view')!.parentElement as HTMLElement;
    expect(first.textContent).toContain('Etikett 1');
    expect(first.style.left).toBe('70mm');
    expect(first.style.top).toBe('0.5mm');
    expect(first.style.width).toBe('70mm');
  });

  it('draws cut lines only for formats with cut marks', () => {
    expect(render(testFormats[0], 1).querySelectorAll('.cut-x, .cut-y').length).toBe(0);
    const el = render(testFormats[1], 1);
    expect(el.querySelectorAll('.cut-x').length).toBe(3);
    expect(el.querySelectorAll('.cut-y').length).toBe(6);
  });

  it('shows images and free image space next to the text', () => {
    const fixture = TestBed.createComponent(LabelSheets);
    fixture.componentRef.setInput('grid', testFormats[0]);
    fixture.componentRef.setInput('padding', 2);
    fixture.componentRef.setInput('image', {
      position: ImagePosition.ImageRight,
      size: 50,
      hideIfMissing: false,
      smallCount: 0,
      smallSize: 8,
    });
    fixture.componentRef.setInput('pages', [
      [label('Bild', '/images/a.jpg'), label('Frei', ''), label('Ohne')],
    ]);
    fixture.detectChanges();
    const labels = [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-label-view')];
    const boxes = labels.map((l) => l.querySelector<HTMLElement>('.image'));

    expect(boxes[0]!.querySelector('img')!.getAttribute('src')).toBe('/images/a.jpg');
    // 50 mm do not fit on 70 x 37 mm: 33 mm are left inside the margins.
    expect(boxes[0]!.style.width).toBe('33mm');
    expect(boxes[0]!.style.height).toBe('33mm');
    expect(labels[0].querySelector('.image-right')).not.toBeNull();
    expect(boxes[1]!.querySelector('img')).toBeNull();
    expect(boxes[2]).toBeNull();
  });

  it('shows a row of small images below the cover for left, right and top positions', () => {
    for (const pos of [ImagePosition.ImageLeft, ImagePosition.ImageRight, ImagePosition.ImageTop]) {
      const fixture = TestBed.createComponent(LabelSheets);
      fixture.componentRef.setInput('grid', testFormats[0]);
      fixture.componentRef.setInput('padding', 2);
      fixture.componentRef.setInput('image', {
        position: pos,
        size: 25,
        hideIfMissing: true,
        smallCount: 3,
        smallSize: 8,
      });
      fixture.componentRef.setInput('pages', [
        [label('Mit Bildern', '/cover.jpg', ['/s1.jpg', '/s2.jpg'])],
      ]);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const smalls = [...el.querySelectorAll('.small-image img')].map((i) => i.getAttribute('src'));
      expect(smalls).toEqual(['/s1.jpg', '/s2.jpg']);
      expect(el.querySelector('.image-block')).not.toBeNull();
    }
  });

  it('shows text as text, never as HTML', () => {
    const fixture = TestBed.createComponent(LabelSheets);
    fixture.componentRef.setInput('grid', testFormats[0]);
    fixture.componentRef.setInput('pages', [[label('<b>x</b>')]]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('b')).toBeNull();
    expect(el.textContent).toContain('<b>x</b>');
  });
});
