import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { EntryService } from '../../entry/entry.service';
import { testEntries, testTypes } from '../../entry/entry-list/entry-list.test-data';
import { SchemaService } from '../../schema/schema.service';
import { ToastService } from '../../shared/toast/toast.service';
import { NO_IMAGE, newField } from '../label-fields';
import { Kind, LabelService, SheetFormat, Template, TemplateInput } from '../label.service';
import { testEntry, settle, testFormats, testTemplates } from '../label.test-data';
import { TemplateBuilder } from './template-builder';

describe('TemplateBuilder', () => {
  /** Renders the builder with fake services; id is the route parameter. */
  async function render(
    id?: string,
    templates: Template[] = testTemplates,
    formats: SheetFormat[] = testFormats,
  ) {
    const asTemplate = (templateId: number, input: TemplateInput): Template =>
      ({ ...input, id: templateId, defaultForTypeIds: [] }) as unknown as Template;
    const labels = {
      templates: signal(templates),
      formats: signal(formats),
      load: () => Promise.resolve(),
      createTemplate: vi.fn((input: TemplateInput) => Promise.resolve(asTemplate(9, input))),
      updateTemplate: vi.fn((tid: number, input: TemplateInput) =>
        Promise.resolve({ ...asTemplate(tid, input), defaultForTypeIds: [1] }),
      ),
      setDefaultTemplate: vi.fn(() => Promise.resolve()),
    };
    TestBed.configureTestingModule({
      imports: [TemplateBuilder],
      providers: [
        provideRouter([]),
        { provide: LabelService, useValue: labels },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: () => Promise.resolve() },
        },
        {
          provide: EntryService,
          useValue: {
            list: () => Promise.resolve(testEntries),
            get: (eid: number) => Promise.resolve(testEntry(eid)),
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(TemplateBuilder);
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement, labels, navigate };
  }

  const byText = <T extends HTMLElement>(el: HTMLElement, selector: string, text: string): T =>
    [...el.querySelectorAll<T>(selector)].find((e) => e.textContent?.includes(text))!;

  /** Checkbox, switch or radio button inside the label with the given text. */
  const option = (el: HTMLElement, text: string) =>
    byText(el, 'label', text).querySelector<HTMLInputElement>('input')!;

  const fieldNames = (el: HTMLElement) =>
    [...el.querySelectorAll('.field-name')].map((e) => e.textContent?.trim());

  const choices = (el: HTMLElement) =>
    [...el.querySelectorAll('[role="group"] button')].map((b) =>
      b.textContent?.replace(/\s+/g, ' ').trim(),
    );

  const previewTexts = (el: HTMLElement) =>
    [...el.querySelectorAll('.label-preview p')].map((p) => p.textContent?.trim());

  async function setName(f: ComponentFixture<TemplateBuilder>, value: string) {
    const input = (f.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '#template-name',
    )!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle(f);
  }

  async function click(fixture: ComponentFixture<TemplateBuilder>, target: HTMLElement) {
    target.click();
    await settle(fixture);
  }

  async function submit(fixture: ComponentFixture<TemplateBuilder>) {
    const form = (fixture.nativeElement as HTMLElement).querySelector('form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);
  }

  it('offers columns with a hint when not every type has them', async () => {
    const { el } = await render();
    expect(choices(el)).toEqual([
      '+ Nummer',
      '+ Art',
      '+ Verfügbar',
      '+ Beschreibung',
      '+ Freier Text',
      '+ Farbe',
      '+ Kochtyp nur bei Kartoffel',
      '+ Notiz nur bei Kartoffel',
      '+ Veredelt nur bei Tomate',
    ]);
  });

  it('hides columns that not every type has with the toggle', async () => {
    const { fixture, el } = await render();
    await click(fixture, option(el, 'Nur Felder, die alle gewählten Arten haben'));
    expect(choices(el)).toContain('+ Farbe');
    expect(choices(el).some((c) => c?.includes('nur bei'))).toBe(false);
    expect(el.textContent).toContain('3 Felder sind ausgeblendet');
  });

  it('creates a template for several types and sends the right data', async () => {
    const { fixture, el, labels, navigate } = await render();
    await setName(fixture, 'Beide');
    await click(fixture, option(el, 'Ausgewählte Arten'));
    await click(fixture, option(el, 'Kartoffel'));
    await click(fixture, option(el, 'Tomate'));
    await click(fixture, byText(el, '[role="group"] button', 'Farbe'));
    await click(fixture, byText(el, '[role="group"] button', 'Kochtyp'));
    expect(fieldNames(el)).toEqual(['Name', 'Farbe', 'Kochtyp']);

    // Move "Kochtyp" up and keep its line when a type does not have it.
    await click(fixture, el.querySelector<HTMLElement>('[aria-label="„Kochtyp“ nach oben"]')!);
    expect(fieldNames(el)).toEqual(['Name', 'Kochtyp', 'Farbe']);
    // The drag handle also moves with ArrowDown / ArrowUp when focused.
    const handle = el.querySelector<HTMLElement>('[aria-label="„Kochtyp“ ziehen zum Sortieren"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await settle(fixture);
    expect(fieldNames(el)).toEqual(['Name', 'Farbe', 'Kochtyp']);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await settle(fixture);
    expect(fieldNames(el)).toEqual(['Name', 'Kochtyp', 'Farbe']);
    const kochtyp = byText(el, '[aria-label="Felder auf dem Etikett"] > li', 'Kochtyp');
    await click(fixture, option(kochtyp, 'Ausblenden, wenn nicht vorhanden'));

    // The default is chosen inside the collapsed list.
    const defaults = el.querySelector<HTMLElement>('[aria-label="Standard für"]')!;
    expect(defaults.textContent).toContain('bisher „Tomaten“');
    await click(fixture, option(defaults, 'Kartoffel'));

    await submit(fixture);
    expect(labels.createTemplate).toHaveBeenCalledExactlyOnceWith({
      name: 'Beide',
      sheetFormatId: 1,
      appliesToAll: false,
      plantTypeIds: [1, 2],
      padding: 2,
      image: NO_IMAGE,
      fields: [
        newField(Kind.KindName),
        { ...newField(Kind.KindAttribute, [21]), hideIfMissing: false },
        newField(Kind.KindAttribute, [10, 20]),
      ],
    });
    expect(labels.setDefaultTemplate).toHaveBeenCalledExactlyOnceWith(2, 9);
    expect(navigate).toHaveBeenCalledWith(['/etiketten']);
  });

  it('shows in the preview what the toggle does', async () => {
    const { fixture, el } = await render();
    // The first entry "Afra" is a Kartoffel, so it has no column "Veredelt".
    await click(fixture, byText(el, '[role="group"] button', 'Veredelt'));
    await click(fixture, byText(el, '[role="group"] button', 'Farbe'));
    expect(previewTexts(el)).toEqual(['Afra', 'Farbe: Rot']);

    const veredelt = byText(el, '[aria-label="Felder auf dem Etikett"] > li', 'Veredelt');
    await click(fixture, option(veredelt, 'Ausblenden, wenn nicht vorhanden'));
    expect(previewTexts(el)).toEqual(['Afra', 'Veredelt: –', 'Farbe: Rot']);
  });

  it('finds the sample entry with a fuzzy search', async () => {
    const { fixture, el, labels } = await render();
    const field = el.querySelector<HTMLInputElement>('[role="combobox"]')!;
    const type = async (text: string) => {
      field.dispatchEvent(new Event('focus'));
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await settle(fixture);
    };
    const enter = async () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      field.dispatchEvent(event);
      await settle(fixture);
      return event;
    };
    expect(field.value).toContain('Afra');

    await type('ochsenhrez'); // with a typo
    await enter();
    expect(field.value).toContain('Ochsenherz');
    expect(previewTexts(el)).toEqual(['Ochsenherz']);

    // Without a match nothing is offered to create and Enter does not submit the form.
    await type('xyzxyz');
    expect(el.textContent).toContain('Keine Treffer');
    expect(el.textContent).not.toContain('neu anlegen');
    expect((await enter()).defaultPrevented).toBe(true);
    field.dispatchEvent(new Event('blur'));
    await settle(fixture);
    expect(field.value).toContain('Ochsenherz');
    expect(labels.createTemplate).not.toHaveBeenCalled();

    // An entry outside the scope is replaced by the first fitting one.
    await click(fixture, option(el, 'Ausgewählte Arten'));
    await click(fixture, option(el, 'Kartoffel'));
    expect(field.isConnected ? field.value : '').not.toContain('Ochsenherz');
    expect(previewTexts(el)).toEqual(['Afra']);
  });

  it('places the cover image and saves its settings', async () => {
    const { fixture, el, labels } = await render();
    const change = async (selector: string, value: string) => {
      const field = el.querySelector<HTMLInputElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await settle(fixture);
    };
    expect(el.querySelector('#image-size')).toBeNull();

    await change('#image-position', 'right');
    // The sample "Afra" has no image: the text uses the full width by default.
    expect(el.textContent).toContain('„Afra“ hat kein Bild.');
    expect(el.querySelector('.label-preview .image')).toBeNull();
    await click(fixture, option(el, 'Ausblenden, wenn nicht vorhanden'));
    expect(el.querySelector('.label-preview .image')).not.toBeNull();

    await change('#image-size', '40');
    expect(el.textContent).toContain('auf 33 mm verkleinert');
    await change('#image-size', '25,5');
    expect(el.textContent).not.toContain('verkleinert');

    await submit(fixture);
    expect(labels.createTemplate.mock.calls[0][0].image).toEqual({
      position: 'right',
      size: 25.5,
      hideIfMissing: false,
      smallCount: 0,
      smallSize: 8,
    });
  });

  it('configures small images below the cover, detects unsaved changes and hides fields without cover', async () => {
    const { fixture, el, labels } = await render();
    const change = async (selector: string, value: string) => {
      const field = el.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await settle(fixture);
    };

    expect(el.querySelector('#small-image-count')).toBeNull();
    await change('#image-position', 'left');
    expect(el.querySelector('#small-image-size')).toBeNull();

    await change('#small-image-count', '3');
    expect(el.textContent).toContain('Nicht gespeicherte Änderungen');
    expect(el.textContent).toContain('„Afra“ hat keine weiteren Bilder.');
    await change('#small-image-size', '10,5');
    expect(el.textContent).toContain(
      'Welche Bilder erscheinen, wählst du beim Drucken pro Eintrag.',
    );

    await submit(fixture);
    expect(labels.createTemplate.mock.calls[0][0].image).toMatchObject({
      position: 'left',
      smallCount: 3,
      smallSize: 10.5,
    });
  });

  it('has no toggle for fields that always have a value', async () => {
    const { el } = await render();
    expect(fieldNames(el)).toEqual(['Name']);
    expect(el.textContent).not.toContain('Ausblenden, wenn nicht vorhanden');
  });

  it('opens and updates an existing template', async () => {
    const { fixture, el, labels } = await render('2');
    expect(el.querySelector<HTMLInputElement>('#template-name')!.value).toBe('Tomaten');
    expect(fieldNames(el)).toEqual(['Name', 'Farbe']);
    expect(el.textContent).not.toContain('Nicht gespeicherte Änderungen');

    await setName(fixture, 'Tomaten neu');
    expect(el.textContent).toContain('Nicht gespeicherte Änderungen');
    // Take the default away again.
    const defaults = el.querySelector<HTMLElement>('[aria-label="Standard für"]')!;
    await click(fixture, option(defaults, 'Tomate'));

    await submit(fixture);
    expect(labels.updateTemplate).toHaveBeenCalledTimes(1);
    expect(labels.updateTemplate.mock.calls[0][0]).toBe(2);
    expect(labels.updateTemplate.mock.calls[0][1].name).toBe('Tomaten neu');
    expect(labels.createTemplate).not.toHaveBeenCalled();
    expect(labels.setDefaultTemplate).toHaveBeenCalledExactlyOnceWith(1, null);
  });

  it('links columns of new types when opening and points it out', async () => {
    const onlyTomate = {
      ...testTemplates[0],
      fields: [{ ...newField(Kind.KindAttribute, [10]), id: 1 }],
    };
    const { el } = await render('1', [onlyTomate]);
    expect(el.textContent).toContain('Sie wurden ergänzt bei: Farbe');
    expect(el.textContent).toContain('Nicht gespeicherte Änderungen');
  });

  it('marks a field whose column was deleted', async () => {
    const orphan = {
      ...testTemplates[0],
      fields: [{ ...newField(Kind.KindAttribute, []), id: 1 }],
    };
    const { el } = await render('1', [orphan]);
    expect(fieldNames(el)).toEqual(['Unbekannte Spalte']);
    expect(el.textContent).toContain('Spalte nicht mehr vorhanden');
  });

  it('warns when the fields do not fit on the label', async () => {
    const big = {
      ...testTemplates[0],
      fields: [{ ...newField(Kind.KindName), fontSize: 72, maxLines: 2, id: 1 }],
    };
    const { el } = await render('1', [big]);
    expect(el.textContent).toContain('bis zu 61 mm Höhe, auf dem Etikett sind 33 mm frei');
  });

  it('subtracts a top image from the available height in the space warning', async () => {
    const top = {
      ...testTemplates[0],
      image: {
        position: 'top' as const,
        size: 15,
        hideIfMissing: false,
        smallCount: 0,
        smallSize: 8,
      },
      fields: [{ ...newField(Kind.KindName), fontSize: 36, maxLines: 2, id: 1 }],
    };
    const { el } = await render('1', [top as Template]);
    expect(el.querySelector('.label-preview .image-top')).not.toBeNull();
    // Inner height 33 mm minus 15 mm image minus 2 mm gap = 16 mm.
    expect(el.textContent).toContain('auf dem Etikett sind 16 mm frei');
  });

  it('explains when padding leaves no room instead of showing a negative height', async () => {
    const padded = { ...testTemplates[0], padding: 20 };
    const { el } = await render('1', [padded]);
    expect(el.textContent).toContain('Der Innenabstand lässt auf dem Etikett keinen Platz');
  });

  it('also warns when padding leaves no width on a narrow label', async () => {
    const narrow = { ...testFormats[0], labelWidth: 40, labelHeight: 80 };
    const padded = { ...testTemplates[0], padding: 20 };
    const { fixture, el } = await render('1', [padded], [narrow]);
    const warning = 'Der Innenabstand lässt auf dem Etikett keinen Platz für Inhalt.';
    expect(el.textContent).toContain(warning);

    const field = el.querySelector<HTMLInputElement>('#template-padding')!;
    field.value = '19';
    field.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(el.textContent).not.toContain(warning);
  });

  it('shows an error of the backend and stays on the page', async () => {
    const { fixture, el, labels, navigate } = await render();
    labels.createTemplate.mockRejectedValueOnce(new Error('Der Name darf nicht leer sein'));
    await setName(fixture, '   ');
    await submit(fixture);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('nicht leer');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps Save disabled until changed and shows a toast after saving', async () => {
    const { fixture, el } = await render('2');
    const toast = TestBed.inject(ToastService);
    const saveButton = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(saveButton.disabled).toBe(true);

    await setName(fixture, 'Tomaten aktualisiert');
    expect(saveButton.disabled).toBe(false);

    await submit(fixture);
    expect(toast.toasts().map((t) => t.title)).toContain(
      'Vorlage „Tomaten aktualisiert“ gespeichert',
    );
  });

  it('saves a number that is still being typed with Ctrl+S', async () => {
    const { fixture, el, labels } = await render('2');
    const field = el.querySelector<HTMLInputElement>('#template-padding')!;
    // Browsers fire change when a field with typed text loses the focus, jsdom does not.
    field.addEventListener('blur', () => field.dispatchEvent(new Event('change')));
    field.focus();
    field.value = '5';
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    await settle(fixture);
    expect(labels.updateTemplate).toHaveBeenCalledTimes(1);
    expect(labels.updateTemplate.mock.calls[0][1].padding).toBe(5);
  });

  it('keeps the cursor in the field when Ctrl+S has nothing to save', async () => {
    const { fixture, el, labels } = await render('2');
    const field = el.querySelector<HTMLInputElement>('#template-name')!;
    field.focus();
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
    );
    await settle(fixture);
    expect(labels.updateTemplate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });

  it('keeps the focus on the handle when a field moves up', async () => {
    const { fixture, el } = await render('2');
    const handle = el.querySelector<HTMLElement>('[aria-label="„Farbe“ ziehen zum Sortieren"]')!;
    handle.focus();
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
    await settle(fixture);
    expect(fieldNames(el)).toEqual(['Farbe', 'Name']);
    expect(document.activeElement).toBe(handle);
  });

  it('updates instead of creating twice when saving a default failed', async () => {
    const { fixture, el, labels } = await render();
    await setName(fixture, 'Neu');
    await click(fixture, option(el.querySelector('[aria-label="Standard für"]')!, 'Tomate'));
    labels.setDefaultTemplate.mockRejectedValueOnce(new Error('Fehler'));
    await submit(fixture);
    await submit(fixture);
    expect(labels.createTemplate).toHaveBeenCalledTimes(1);
    expect(labels.updateTemplate).toHaveBeenCalledTimes(1);
    expect(labels.updateTemplate.mock.calls[0][0]).toBe(9);
  });

  it('shows an error for a template that no longer exists', async () => {
    const { el } = await render('99');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('existiert nicht mehr');
    expect(el.querySelector('form')).toBeNull();
  });

  describe('leaving', () => {
    beforeEach(() => {
      // jsdom may not implement the methods of <dialog>.
      HTMLDialogElement.prototype.showModal = vi.fn();
      HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.dispatchEvent(new Event('close'));
      });
    });

    it('needs no confirmation without changes', async () => {
      const { fixture } = await render('2');
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });

    it('asks when there are unsaved changes', async () => {
      const { fixture, el } = await render('2');
      await setName(fixture, 'Anders');

      const stay = fixture.componentInstance.canLeave();
      expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
      byText(el, 'dialog button', 'Abbrechen').click();
      expect(await stay).toBe(false);
    });

    it('leaves after confirming', async () => {
      const { fixture, el } = await render('2');
      await setName(fixture, 'Anders');
      // In browsers the close event follows after the click handler.
      HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        queueMicrotask(() => this.dispatchEvent(new Event('close')));
      });
      const leave = fixture.componentInstance.canLeave();
      byText(el, 'dialog button', 'Verwerfen').click();
      expect(await leave).toBe(true);
    });
  });
});
