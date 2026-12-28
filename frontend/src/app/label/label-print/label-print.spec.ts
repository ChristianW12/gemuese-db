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

  it('shows the template of the query parameter in the field for all', async () => {
    const { el } = await render({ eintrag: '1', vorlage: '2' });
    const field = () => el.querySelector<HTMLSelectElement>('#print-template-all')!;
    expect(field().value).toBe('2');

    // A fresh selection without ?vorlage= falls back to the first template.
    const fresh = await open({ eintrag: '1' });
    expect(fresh.el.querySelector<HTMLSelectElement>('#print-template-all')!.value).toBe('1');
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
      { key: 1, entryId: 1, count: 500, templateId: 2, imageIds: null },
      { key: 2, entryId: 2, count: 500, templateId: 2, imageIds: null },
      { key: 3, entryId: 3, count: 500, templateId: 1, imageIds: null },
      { key: 4, entryId: 4, count: 501, templateId: 1, imageIds: null },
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
      image: {
        position: ImagePosition.ImageLeft,
        size: 20,
        hideIfMissing: true,
        smallCount: 0,
        smallSize: 8,
      },
    };
    const t2: Template = {
      ...testTemplates[1],
      image: {
        position: ImagePosition.ImageLeft,
        size: 20,
        hideIfMissing: true,
        smallCount: 0,
        smallSize: 8,
      },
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

  it('prints a count that is still being typed with Ctrl+P', async () => {
    const { el, update } = await render({ eintrag: '1' });
    const printed: number[][] = [];
    vi.spyOn(window, 'print').mockImplementation(() => void printed.push(sheets(el)));
    const field = el.querySelector<HTMLInputElement>('[aria-label="Anzahl für „Ochsenherz“"]')!;
    // Browsers fire change when a field with typed text loses the focus, jsdom does not.
    field.addEventListener('blur', () => field.dispatchEvent(new Event('change')));
    const pressCtrlP = async () => {
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }),
      );
      await update();
    };
    field.focus();
    field.value = '5';
    await pressCtrlP();
    expect(printed).toEqual([[5]]);
    expect(document.activeElement).toBe(field);

    // Also prints when nothing has changed since.
    await pressCtrlP();
    expect(printed).toEqual([[5], [5]]);
  });

  it('clears the search with the keyboard', async () => {
    const { el, enter, update } = await render();
    await enter('[type="search"]', 'Afra', 'input');
    // Enter and Space only fire click, no mousedown.
    el.querySelector<HTMLButtonElement>('[aria-label="Suche leeren"]')!.click();
    await update();
    expect(el.querySelector<HTMLInputElement>('[type="search"]')!.value).toBe('');
    expect(el.querySelector('[aria-label="Suchergebnisse"]')).toBeNull();
  });

  it('asks for a template first', async () => {
    const { el } = await render({}, []);
    expect(el.textContent).toContain('Erste Vorlage anlegen');
  });

  describe('small images', () => {
    const withSmall = (id: number, name: string, smallCount: number): Template => ({
      ...testTemplates[0],
      id,
      name,
      image: {
        position: ImagePosition.ImageLeft,
        size: 25,
        hideIfMissing: true,
        smallCount,
        smallSize: 8,
      },
    });
    const entryWithImages = (id: number) => {
      const base = testEntry(id);
      if (id === 1) {
        return {
          ...base,
          coverUrl: '/cover.jpg',
          images: [
            { id: 10, url: '/cover.jpg', isCover: true, updatedAt: '' },
            { id: 11, url: '/s1.jpg', isCover: false, updatedAt: '' },
            { id: 12, url: '/s2.jpg', isCover: false, updatedAt: '' },
            { id: 13, url: '/s3.jpg', isCover: false, updatedAt: '' },
          ],
        };
      }
      return base;
    };

    async function renderSmall(params: Record<string, string>, templates: Template[]) {
      const entries = testEntries.map((e) => (e.id === 1 ? { ...e, coverUrl: '/cover.jpg' } : e));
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
              get: (id: number) => Promise.resolve(entryWithImages(id)),
            },
          },
        ],
      });
      return open(params);
    }

    const labelSmallSrcs = (el: HTMLElement) =>
      [...el.querySelectorAll('app-label-sheets .small-image img')].map((i) =>
        i.getAttribute('src'),
      );

    it('preselects the first non-cover images, lets the user pick order and disables at max', async () => {
      const { el, button, update } = await renderSmall({ eintrag: '1' }, [
        withSmall(1, 'Klein', 2),
      ]);
      expect(labelSmallSrcs(el)).toEqual(['/s1.jpg', '/s2.jpg']);
      expect(button('Kleine Bilder: 2 von 2')).toBeDefined();

      button('Kleine Bilder: 2 von 2').click();
      await update();

      // At limit: unselected third thumbnail is disabled.
      const btn = (label: string) =>
        el.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
      expect(btn('Bild 3 auswählen').disabled).toBe(true);

      // Deselect first, select third -> order is [s2, s3].
      btn('Bild 1 abwählen (Position 1)').click();
      await update();
      btn('Bild 3 auswählen').click();
      await update();
      expect(labelSmallSrcs(el)).toEqual(['/s2.jpg', '/s3.jpg']);

      // Reopening keeps the selection.
      const reopened = await open();
      expect(labelSmallSrcs(reopened.el)).toEqual(['/s2.jpg', '/s3.jpg']);

      // Automatisch restores the first non-cover images.
      reopened.button('Kleine Bilder: 2 von 2').click();
      await reopened.update();
      reopened.button('Automatisch').click();
      await reopened.update();
      expect(labelSmallSrcs(reopened.el)).toEqual(['/s1.jpg', '/s2.jpg']);
    });

    it('keeps explicit selection when switching to a template with fewer small images', async () => {
      const { el, button, select, update } = await renderSmall({ eintrag: '1' }, [
        withSmall(1, 'Zwei', 2),
        withSmall(2, 'Eins', 1),
      ]);
      button('Kleine Bilder: 2 von 2').click();
      await update();
      el.querySelector<HTMLButtonElement>('[aria-label="Bild 1 abwählen (Position 1)"]')!.click();
      await update();
      el.querySelector<HTMLButtonElement>('[aria-label="Bild 3 auswählen"]')!.click();
      await update();
      expect(labelSmallSrcs(el)).toEqual(['/s2.jpg', '/s3.jpg']);

      await select('[aria-label="Vorlage für „Ochsenherz“"]', '2');
      expect(labelSmallSrcs(el)).toEqual(['/s2.jpg']);
      await select('[aria-label="Vorlage für „Ochsenherz“"]', '1');
      expect(labelSmallSrcs(el)).toEqual(['/s2.jpg', '/s3.jpg']);
    });

    it('does not move up a hidden image when deselecting the visible one', async () => {
      const { el, button, select, update } = await renderSmall({ eintrag: '1' }, [
        withSmall(1, 'Zwei', 2),
        withSmall(2, 'Eins', 1),
      ]);
      const click = async (label: string) => {
        el.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
        await update();
      };
      button('Kleine Bilder: 2 von 2').click();
      await update();
      await click('Bild 1 abwählen (Position 1)');
      await click('Bild 3 auswählen');

      await select('[aria-label="Vorlage für „Ochsenherz“"]', '2');
      expect(labelSmallSrcs(el)).toEqual(['/s2.jpg']);
      await click('Bild 2 abwählen (Position 1)');
      expect(button('Kleine Bilder: 0 von 1')).toBeDefined();
      expect(labelSmallSrcs(el)).toEqual([]);
    });

    it('shows a hint when the entry has no additional images', async () => {
      const { el, button, update } = await renderSmall({ eintrag: '3' }, [
        withSmall(1, 'Klein', 2),
      ]);
      button('Kleine Bilder: 0 von 2').click();
      await update();
      expect(el.textContent).toContain('Keine weiteren Bilder vorhanden');
    });

    it('ignores unloaded picker thumbnails but waits for unloaded small images on labels', async () => {
      const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
      print.mockClear();
      const { el, button, update } = await renderSmall({ eintrag: '1' }, [
        withSmall(1, 'Klein', 2),
      ]);
      button('Kleine Bilder: 2 von 2').click();
      await update();

      // Sheet images are complete; only the picker thumbnail is still unloaded.
      const sheetImgs = [...el.querySelectorAll<HTMLImageElement>('app-label-sheets img')];
      const sheetSpies = sheetImgs.map((img) =>
        vi.spyOn(img, 'complete', 'get').mockReturnValue(true),
      );
      const thumb = el.querySelector<HTMLImageElement>('img[loading="lazy"]')!;
      vi.spyOn(thumb, 'complete', 'get').mockReturnValue(false);
      button('Drucken').click();
      await update();
      expect(print).toHaveBeenCalledTimes(1);

      // Unloaded small image on the sheet MUST block printing.
      print.mockClear();
      const smallIdx = sheetImgs.findIndex((img) => img.closest('.small-image'));
      const sheetSmall = sheetImgs[smallIdx];
      const smallComplete = sheetSpies[smallIdx];
      smallComplete.mockReturnValue(false);
      button('Drucken').click();
      await update();
      expect(print).not.toHaveBeenCalled();

      smallComplete.mockReturnValue(true);
      sheetSmall.dispatchEvent(new Event('load'));
      await update();
      expect(print).toHaveBeenCalledTimes(1);
    });
  });
});
