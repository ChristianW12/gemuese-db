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
    const select = async (selector: string, value: string) => {
      const field = el.querySelector<HTMLSelectElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await update();
    };
    const add = async (query: string) => {
      await enter('[type="search"]', query, 'input');
      el.querySelector<HTMLElement>('[aria-label="Suchergebnisse"] button')!.click();
      await update();
    };
    return { el, update, button, enter, select, add };
  }

  const rowTemplateName = (el: HTMLElement, entryName: string) =>
    el
      .querySelector<HTMLSelectElement>(`[aria-label="Vorlage für „${entryName}“"]`)!
      .selectedOptions[0].textContent?.trim();
  /** Number of printed labels per sheet across all groups. */
  const sheets = (el: HTMLElement) =>
    [...el.querySelectorAll('.label-page')].map((p) => p.querySelectorAll('app-label-view').length);
  const firstLabel = (el: HTMLElement) =>
    [...el.querySelector('app-label-view')!.querySelectorAll('p')].map((p) =>
      p.textContent?.trim(),
    );

  it('preselects the default template of each entry type', async () => {
    const { el } = await render({ eintrag: '1' });
    expect(rowTemplateName(el, 'Ochsenherz')).toBe('Tomaten');
    expect(sheets(el)).toEqual([1]);
    expect(firstLabel(el)).toEqual(['Ochsenherz', 'Farbe: Rot']);
    expect(el.textContent).toContain('1 Etikett auf 1 Seite');
  });

  it('never mixes two templates on one page, even with the same sheet format', async () => {
    const { el } = await render({ eintrag: '1,3' });
    expect(rowTemplateName(el, 'Ochsenherz')).toBe('Tomaten');
    expect(rowTemplateName(el, 'Afra')).toBe('Alle');
    expect(sheets(el)).toEqual([1, 1]);
    expect(el.textContent).toContain('2 Etiketten auf 2 Seiten');
    expect(el.textContent).toContain('Jede Vorlage beginnt auf einer neuen Seite.');
  });

  it('merges entries with the same template in order of first appearance', async () => {
    // Tomate (Tomaten), Kartoffel (Alle), Tomate (Tomaten) -> 2 groups: [Tomaten: 2], [Alle: 1]
    const { el } = await render({ eintrag: '1,3,2' });
    expect(sheets(el)).toEqual([2, 1]);
    expect(el.textContent).toContain('Tomaten: 2 Etiketten, 1 Seite');
    expect(el.textContent).toContain('Alle: 1 Etikett, 1 Seite');
  });

  it('applies start position only to the first group', async () => {
    const { el } = await render({ eintrag: '1,3', anzahl: '24', start: '2' });
    // Group 1 (Tomaten): 23 + 1 pages; Group 2 (Alle): 1 full page starting at 1.
    expect(sheets(el)).toEqual([23, 1, 24]);
    expect(el.textContent).toContain('Startposition für „Tomaten“');
  });

  it('shows a hint when groups use different sheet formats', async () => {
    const otherFormat: Template = { ...testTemplates[0], sheetFormatId: 2 };
    const { el } = await render({ eintrag: '1,3' }, [otherFormat, testTemplates[1]]);
    expect(el.textContent).toContain('verschiedene Bogenformate');
  });

  it('marks an entry without a matching template and skips it when printing', async () => {
    const onlyTomate = [testTemplates[1]];
    const { el } = await render({ eintrag: '3' }, onlyTomate);
    expect(el.textContent).toContain('Keine passende Vorlage');
    expect(sheets(el)).toEqual([]);
  });

  it('sets a template for all matching entries and hints about skipped ones', async () => {
    const { el, select, button, update } = await render({ eintrag: '1,3' });
    await select('#print-template-all', '2'); // Tomaten only
    button('Setzen').click();
    await update();
    expect(rowTemplateName(el, 'Ochsenherz')).toBe('Tomaten');
    expect(rowTemplateName(el, 'Afra')).toBe('Alle');
    expect(el.textContent).toContain('Bei 1 Eintrag gilt diese Vorlage nicht');
  });

  it('allows the same entry with two different templates and increments same template', async () => {
    const { el, select, add } = await render({ eintrag: '1' });
    // Adding Ochsenherz again with same template (Tomaten) increments count to 2.
    await add('Ochsenherz');
    expect(el.querySelectorAll('[aria-label="Ausgewählte Einträge"] > li').length).toBe(1);
    expect(
      el.querySelector<HTMLInputElement>('[aria-label="Anzahl für „Ochsenherz“"]')!.value,
    ).toBe('2');

    // Switch existing row to "Alle" (count 2), then add Ochsenherz again -> gets default "Tomaten" (count 1).
    await select('[aria-label="Vorlage für „Ochsenherz“"]', '1');
    await add('Ochsenherz');
    expect(el.querySelectorAll('[aria-label="Ausgewählte Einträge"] > li').length).toBe(2);
    expect(sheets(el)).toEqual([2, 1]);
  });

  it('ignores invalid parameters and unknown entries', async () => {
    const { el } = await render({ eintrag: '1', vorlage: '99', anzahl: '501', start: '25' });
    expect(rowTemplateName(el, 'Ochsenherz')).toBe('Tomaten');
    expect(sheets(el)).toEqual([1]);
    expect(el.querySelector<HTMLInputElement>('#print-start')!.value).toBe('1');

    const empty = await open({ eintrag: 'abc', anzahl: '3' });
    // Invalid eintrag keeps the previous selection without crashing.
    expect(empty.el.textContent).toContain('Ochsenherz');
  });

  it('starts a fresh selection when ?eintrag= is passed even if already selected', async () => {
    await render({ eintrag: '1', anzahl: '5', start: '3' });
    const added = await open();
    await added.add('Afra');
    expect(sheets(added.el)).toEqual([5, 1]);

    // Navigating with ?eintrag=1 replaces the whole selection and resets start.
    const fresh = await open({ eintrag: '1' });
    expect(sheets(fresh.el)).toEqual([1]);
    expect(fresh.el.querySelector<HTMLInputElement>('#print-start')!.value).toBe('1');
  });

  it('changes numbers and start position by hand', async () => {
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

  it('refuses more than 2000 labels across all groups combined', async () => {
    const { el, button } = await render({ eintrag: '1' });
    const state = TestBed.inject(LabelPrintState);
    state.items.set([
      { key: 1, entryId: 1, count: 500, templateId: 2 },
      { key: 2, entryId: 2, count: 500, templateId: 2 },
      { key: 3, entryId: 3, count: 500, templateId: 1 },
      { key: 4, entryId: 4, count: 501, templateId: 1 },
    ]);
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    expect(el.textContent).toContain('Höchstens 2.000 Etiketten pro Druck');
    expect(button('Drucken').disabled).toBe(true);
    expect(sheets(el)).toEqual([]);
  });

  it('waits for cover images across all groups before printing', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    print.mockClear();
    const t1: Template = {
      ...testTemplates[0],
      image: { position: ImagePosition.ImageLeft, size: 20, hideIfMissing: true },
    };
    const t2: Template = {
      ...testTemplates[1],
      image: { position: ImagePosition.ImageLeft, size: 20, hideIfMissing: true },
    };
    const entries = testEntries.map((e) =>
      e.id === 1
        ? { ...e, coverUrl: '/images/a.jpg' }
        : e.id === 3
          ? { ...e, coverUrl: '/images/b.jpg' }
          : e,
    );
    const { el, button, update } = await render({ eintrag: '1,3' }, [t1, t2], entries);
    const images = [...el.querySelectorAll('img')];
    expect(images.map((i) => i.getAttribute('src'))).toEqual(['/images/a.jpg', '/images/b.jpg']);

    const c0 = vi.spyOn(images[0], 'complete', 'get').mockReturnValue(false);
    const c1 = vi.spyOn(images[1], 'complete', 'get').mockReturnValue(false);
    button('Drucken').click();
    await update();
    expect(print).not.toHaveBeenCalled();
    expect(button('Bilder werden geladen ...').disabled).toBe(true);

    c0.mockReturnValue(true);
    images[0].dispatchEvent(new Event('load'));
    await update();
    expect(print).not.toHaveBeenCalled();

    c1.mockReturnValue(true);
    images[1].dispatchEvent(new Event('load'));
    await update();
    expect(print).toHaveBeenCalledTimes(1);
    expect(button('Drucken').disabled).toBe(false);
  });

  it('asks for a template first', async () => {
    const { el } = await render({}, []);
    expect(el.textContent).toContain('Erste Vorlage anlegen');
  });
});
