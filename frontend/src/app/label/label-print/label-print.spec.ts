import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testEntries, testTypes } from '../../entry/entry-list/entry-list.test-data';
import { EntryService } from '../../entry/entry.service';
import { SchemaService } from '../../schema/schema.service';
import { LabelPrintState } from '../label-print-state';
import { ImagePosition, LabelService, Template } from '../label.service';
import { settle, testEntry, testFormats, testTemplates } from '../label.test-data';
import { LabelPrint } from './label-print';

// Entries: 1 Ochsenherz and 2 Goldene Königin (Tomate), 3 Afra and 4 Linda (Kartoffel).
describe('LabelPrint', () => {
  async function render(
    params: Record<string, string> = {},
    templates: Template[] = testTemplates,
    entries = testEntries,
  ) {
    TestBed.configureTestingModule({
      imports: [LabelPrint],
      providers: [
        provideRouter([]),
        {
          provide: LabelService,
          useValue: {
            templates: signal(templates),
            formats: signal(testFormats),
            load: () => Promise.resolve(),
          },
        },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: () => Promise.resolve() },
        },
        {
          provide: EntryService,
          useValue: {
            list: () => Promise.resolve(entries),
            get: (id: number) => Promise.resolve(testEntry(id)),
          },
        },
      ],
    });
    return open(params);
  }

  /** Opens the page; the state service stays the same within a test. */
  async function open(params: Record<string, string> = {}) {
    const fixture = TestBed.createComponent(LabelPrint);
    for (const [key, value] of Object.entries(params)) fixture.componentRef.setInput(key, value);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const update = () => settle(fixture);
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
    const enter = async (selector: string, value: string, event: 'input' | 'change') => {
      const field = el.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event(event));
      await update();
    };
    const add = async (query: string) => {
      await enter('[type="search"]', query, 'input');
      el.querySelector<HTMLElement>('[aria-label="Suchergebnisse"] button')!.click();
      await update();
    };
    return { el, update, button, enter, add };
  }

  const templateName = (el: HTMLElement) =>
    el.querySelector<HTMLSelectElement>('#print-template')!.selectedOptions[0].textContent?.trim();
  /** Number of printed labels per sheet. */
  const sheets = (el: HTMLElement) =>
    [...el.querySelectorAll('.label-page')].map((p) => p.querySelectorAll('app-label-view').length);
  const firstLabel = (el: HTMLElement) =>
    [...el.querySelector('app-label-view')!.querySelectorAll('p')].map((p) =>
      p.textContent?.trim(),
    );

  it('preselects the default template of the type', async () => {
    const { el } = await render({ eintrag: '1' });
    expect(templateName(el)).toBe('Tomaten');
    expect(sheets(el)).toEqual([1]);
    expect(firstLabel(el)).toEqual(['Ochsenherz', 'Farbe: Rot']);
    expect(el.textContent).toContain('1 Etikett auf 1 Seite');
  });

  it('uses the first template that fits entries of different types', async () => {
    const { el, add } = await render({ eintrag: '1' });
    await add('Afra');
    expect(templateName(el)).toBe('Alle');
    expect(sheets(el)).toEqual([2]);
  });

  it('marks entries the template is not made for and does not print them', async () => {
    const { el } = await render({ eintrag: '3', vorlage: '2' });
    expect(templateName(el)).toBe('Tomaten');
    expect(el.textContent).toContain('Wird nicht gedruckt: Vorlage gilt nicht für Kartoffel');
    expect(sheets(el)).toEqual([]);
  });

  it('applies number and start position from the address', async () => {
    const { el } = await render({ eintrag: '1', anzahl: '24', start: '2' });
    expect(sheets(el)).toEqual([23, 1]);
    expect(el.textContent).toContain('24 Etiketten auf 2 Seiten');
  });

  it('ignores invalid parameters', async () => {
    const { el } = await render({ eintrag: '1', vorlage: '99', anzahl: '501', start: '25' });
    expect(templateName(el)).toBe('Tomaten');
    expect(sheets(el)).toEqual([1]);
    expect(el.querySelector<HTMLInputElement>('#print-start')!.value).toBe('1');
  });

  it('ignores an unknown entry', async () => {
    const { el, button } = await render({ eintrag: 'abc', anzahl: '3' });
    expect(el.textContent).toContain('Noch keine Einträge ausgewählt.');
    expect(button('Drucken').disabled).toBe(true);
  });

  it('changes the numbers and the start position by hand', async () => {
    const { el, button, enter, add, update } = await render({ eintrag: '1' });
    await add('Königin');
    await enter('[aria-label="Anzahl für „Ochsenherz“"]', '3', 'change');
    expect(sheets(el)).toEqual([4]);

    await enter('[aria-label="Anzahl für alle"]', '12', 'change');
    button('Anzahl für alle setzen').click();
    await update();
    expect(sheets(el)).toEqual([24]);

    el.querySelector<HTMLElement>('[aria-label="Position 3"]')!.click();
    await update();
    expect(sheets(el)).toEqual([22, 2]);
  });

  it('keeps numbers within the limits', async () => {
    const { el, enter } = await render({ eintrag: '1' });
    const count = '[aria-label="Anzahl für „Ochsenherz“"]';
    await enter(count, '9999', 'change');
    expect(el.querySelector<HTMLInputElement>(count)!.value).toBe('500');
    await enter(count, '0', 'change');
    expect(el.querySelector<HTMLInputElement>(count)!.value).toBe('1');
    await enter(count, '', 'change');
    expect(el.querySelector<HTMLInputElement>(count)!.value).toBe('1');
  });

  it('refuses more labels than allowed', async () => {
    const { el, button } = await render({ eintrag: '1' });
    TestBed.inject(LabelPrintState).items.set(
      [1, 2, 3, 4].map((entryId) => ({ entryId, count: 501 })),
    );
    TestBed.inject(LabelPrintState).templateId.set(1);
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    expect(el.textContent).toContain('Höchstens 2.000 Etiketten pro Druck');
    expect(button('Drucken').disabled).toBe(true);
    expect(sheets(el)).toEqual([]);
  });

  it('opens the print dialog exactly once', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { button } = await render({ eintrag: '1' });
    expect(print).not.toHaveBeenCalled();
    button('Drucken').click();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('waits for the cover images before printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    print.mockClear();
    const withImage: Template = {
      ...testTemplates[0],
      image: { position: ImagePosition.ImageLeft, size: 20, hideIfMissing: true },
    };
    const entries = testEntries.map((e) => (e.id === 1 ? { ...e, coverUrl: '/images/a.jpg' } : e));
    const { el, button, add, update } = await render({ eintrag: '1' }, [withImage], entries);
    await add('Afra'); // has no image
    const images = [...el.querySelectorAll('img')];
    expect(images.map((i) => i.getAttribute('src'))).toEqual(['/images/a.jpg']);

    const complete = vi.spyOn(images[0], 'complete', 'get').mockReturnValue(false);
    button('Drucken').click();
    await update();
    expect(print).not.toHaveBeenCalled();
    expect(button('Bilder werden geladen ...').disabled).toBe(true);

    complete.mockReturnValue(true);
    images[0].dispatchEvent(new Event('load'));
    await update();
    expect(print).toHaveBeenCalledTimes(1);
    expect(button('Drucken').disabled).toBe(false);
  });

  it('keeps the selection, but starts fresh for another entry', async () => {
    await render({ eintrag: '1', anzahl: '5', vorlage: '1' });
    const again = await open();
    expect(sheets(again.el)).toEqual([5]);
    expect(templateName(again.el)).toBe('Alle');

    const other = await open({ eintrag: '2' });
    expect(sheets(other.el)).toEqual([1]);
    expect(firstLabel(other.el)).toEqual(['Goldene Königin', 'Farbe: Gelb']);
  });

  it('asks for a template first', async () => {
    const { el } = await render({}, []);
    expect(el.textContent).toContain('Erste Vorlage anlegen');
  });
});
