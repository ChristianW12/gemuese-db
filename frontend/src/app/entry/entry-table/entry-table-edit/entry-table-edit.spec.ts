import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { PlantType } from '../../../schema/schema.service';
import { SchemaService } from '../../../schema/schema.service';
import type { Row, RowInput, Summary } from '../../entry.service';
import { EntryService } from '../../entry.service';
import { EntryTableEdit } from './entry-table-edit';

const attribute = (id: number, name: string, fieldType: string, options: unknown[] = []) => ({
  id,
  plantTypeId: 1,
  name,
  fieldType,
  sortOrder: id,
  filledCount: 0,
  options,
});

const types = [
  {
    id: 1,
    name: 'Tomate',
    entryCount: 2,
    attributes: [
      attribute(10, 'Farbe', 'select', [
        { id: 100, attributeId: 10, name: 'Rot', usageCount: 1 },
        { id: 101, attributeId: 10, name: 'Gelb', usageCount: 0 },
      ]),
      attribute(11, 'Ertrag', 'number'),
      attribute(12, 'Aussaat', 'months'),
      attribute(13, 'Gekauft', 'date'),
    ],
  },
  {
    id: 2,
    name: 'Kartoffel',
    entryCount: 1,
    attributes: [
      attribute(20, 'farbe', 'select', [
        { id: 200, attributeId: 20, name: 'Blau', usageCount: 1 },
        { id: 201, attributeId: 20, name: 'rot', usageCount: 0 },
      ]),
    ],
  },
] as unknown as PlantType[];

/** Entries of all types; only their number and text values matter here. */
const summaries = [
  { id: 5, attributes: [{ attributeId: 11, name: 'Ertrag', fieldType: 'number', value: '3.5' }] },
  { id: 9, attributes: [{ attributeId: 21, name: 'ertrag', fieldType: 'number', value: '7' }] },
] as unknown as Summary[];

const rows = [
  {
    id: 5,
    name: 'Berner Rose',
    number: 'T-01',
    description: 'Zeile 1\nZeile 2',
    available: true,
    attributes: [
      { attributeId: 10, name: 'Farbe', fieldType: 'select', value: 'Rot', optionId: 100 },
      { attributeId: 11, name: 'Ertrag', fieldType: 'number', value: '3.5', optionId: null },
      { attributeId: 12, name: 'Aussaat', fieldType: 'months', value: '2,3', optionId: null },
      { attributeId: 13, name: 'Gekauft', fieldType: 'date', value: '2026-03-12', optionId: null },
    ],
  },
  { id: 6, name: 'Ochsenherz', number: '', description: '', available: false, attributes: [] },
] as unknown as Row[];

describe('EntryTableEdit', () => {
  async function render(id = '1') {
    HTMLDialogElement.prototype.showModal = vi.fn();
    const updateRows = vi.fn(async (_typeId: number, _rows: RowInput[]) => undefined);
    TestBed.configureTestingModule({
      imports: [EntryTableEdit],
      providers: [
        provideRouter([]),
        {
          provide: EntryService,
          useValue: { listByType: async () => rows, list: async () => summaries, updateRows },
        },
        { provide: SchemaService, useValue: { types: signal(types), load: async () => undefined } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EntryTableEdit);
    fixture.componentRef.setInput('id', id);
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const field = (label: string) =>
      el.querySelector<HTMLInputElement>(`tbody [aria-label="${label}"]`)!;
    const type = async (label: string, value: string) => {
      field(label).value = value;
      field(label).dispatchEvent(new Event('input'));
      await settle();
    };
    /** Enters a cell and returns the values it offers. */
    const offered = async (label: string) => {
      field(label).focus();
      await settle();
      return [...el.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim());
    };
    const saveButton = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Speichern',
    )!;
    return { fixture, el, field, type, offered, settle, saveButton, updateRows, navigate };
  }

  it('shows the stored values and starts without changes', async () => {
    const { el, field, saveButton, fixture } = await render();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(field('Farbe von Berner Rose').value).toBe('Rot');
    expect(field('Farbe von Ochsenherz').value).toBe('');
    expect(field('Ertrag von Berner Rose').value).toBe('3,5');
    expect(field('Aussaat von Berner Rose').textContent?.trim()).toBe('Februar–März');
    expect(field('Beschreibung von Berner Rose').value).toBe('Zeile 1\nZeile 2');
    expect(field('Verfügbar: Ochsenherz').checked).toBe(false);
    expect(saveButton.disabled).toBe(true);
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it('saves only the changed rows and returns to the tables', async () => {
    const { el, type, settle, saveButton, updateRows, navigate, fixture } = await render();
    await type('Farbe von Ochsenherz', ' gelb');
    await type('Ertrag von Ochsenherz', '4,2');
    expect(el.textContent).toContain('1 Eintrag geändert');
    saveButton.click();
    await settle();
    expect(updateRows).toHaveBeenCalledExactlyOnceWith(1, [
      {
        id: 6,
        name: 'Ochsenherz',
        number: '',
        description: '',
        available: false,
        values: [
          { attributeId: 10, value: '', optionId: 101 },
          { attributeId: 11, value: '4,2', optionId: null },
          { attributeId: 12, value: '', optionId: null },
          { attributeId: 13, value: '', optionId: null },
        ],
      },
    ]);
    expect(navigate).toHaveBeenCalledWith(['/tabelle']);
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it('offers the existing values of a column in every row', async () => {
    const { type, offered, field, settle, el } = await render();
    // "rot" of Kartoffel is the same value.
    expect(await offered('Farbe von Ochsenherz')).toEqual(['Blau', 'Gelb', 'Rot']);
    // Values of equally named columns of other types are offered as well.
    expect(await offered('Ertrag von Ochsenherz')).toEqual(['3,5', '7']);

    // Values of unsaved rows count too, but no invalid numbers.
    await type('Farbe von Berner Rose', 'Pink');
    await type('Ertrag von Berner Rose', 'viel');
    expect(await offered('Farbe von Ochsenherz')).toEqual(['Blau', 'Gelb', 'Pink', 'Rot']);
    expect(await offered('Ertrag von Ochsenherz')).toEqual(['3,5', '7']);

    // Date fields hand the values over to the browser.
    field('Gekauft von Ochsenherz').focus();
    await settle();
    const dates = el.querySelector(
      `datalist#${field('Gekauft von Ochsenherz').getAttribute('list')}`,
    );
    expect([...dates!.querySelectorAll('option')].map((o) => o.value)).toEqual(['2026-03-12']);
  });

  it('takes a chosen value and sends an unknown one by name', async () => {
    const { el, type, offered, field, settle, saveButton, updateRows } = await render();
    await offered('Farbe von Ochsenherz');
    el.querySelectorAll('[role="option"]')[1].dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
    );
    await settle();
    expect(field('Farbe von Ochsenherz').value).toBe('Gelb');

    await type('Farbe von Berner Rose', 'Pink ');
    saveButton.click();
    await settle();
    const saved = updateRows.mock.calls[0][1];
    expect(saved.map((row) => row.values![0])).toEqual([
      { attributeId: 10, value: 'Pink', optionId: null },
      { attributeId: 10, value: '', optionId: 101 },
    ]);
  });

  it('does not count a value that was changed back', async () => {
    const { type, saveButton } = await render();
    await type('Ertrag von Ochsenherz', '1');
    expect(saveButton.disabled).toBe(false);
    await type('Ertrag von Ochsenherz', '');
    expect(saveButton.disabled).toBe(true);
  });

  it('blocks saving while a name is missing or a number is invalid', async () => {
    const { field, type, saveButton } = await render();
    await type('Ertrag von Berner Rose', 'viel');
    expect(field('Ertrag von Berner Rose').getAttribute('aria-invalid')).toBe('true');
    expect(saveButton.disabled).toBe(true);
    await type('Ertrag von Berner Rose', '4');
    expect(saveButton.disabled).toBe(false);
    await type('Name', ' ');
    expect(saveButton.disabled).toBe(true);
  });

  it('changes months in the dialog', async () => {
    const { el, field, settle } = await render();
    field('Aussaat von Berner Rose').click();
    await settle();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
    el.querySelector<HTMLInputElement>('dialog input[aria-label="April"]')!.click();
    await settle();
    expect(field('Aussaat von Berner Rose').textContent?.trim()).toBe('Februar–April');
  });

  it('offers months that are already used', async () => {
    const { el, field, settle } = await render();
    field('Aussaat von Ochsenherz').click();
    await settle();
    const used = [...el.querySelectorAll<HTMLButtonElement>('dialog button')].find(
      (b) => b.textContent?.trim() === 'Februar–März',
    );
    used!.click();
    await settle();
    expect(field('Aussaat von Ochsenherz').textContent?.trim()).toBe('Februar–März');
  });

  it('keeps the changes and shows the message when saving fails', async () => {
    const { el, type, settle, updateRows, navigate, fixture } = await render();
    updateRows.mockRejectedValueOnce(new Error('Berner Rose: Der Eintrag existiert nicht mehr'));
    await type('Nummer von Berner Rose', 'T-02');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('existiert nicht mehr');
    expect(navigate).not.toHaveBeenCalled();

    // Leaving now asks first.
    const leaving = fixture.componentInstance.canLeave();
    expect(leaving).toBeInstanceOf(Promise);
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
  });

  it('reports a type that no longer exists', async () => {
    const { el } = await render('99');
    expect(el.textContent).toContain('Die Art existiert nicht mehr');
  });
});
