import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ImageService } from '../../image/image.service';
import { SchemaService } from '../../schema/schema.service';
import { testEntries, testTypes } from '../entry-list/entry-list.test-data';
import { EntryService } from '../entry.service';
import { EntryForm } from './entry-form';

describe('EntryForm', () => {
  /** Renders the form for the entry "Linda" (Kartoffel) without any values. */
  async function render(createOption: (id: number, name: string) => Promise<unknown>) {
    const potato = testTypes[0];
    const entry = {
      ...testEntries[2],
      description: '',
      attributes: potato.attributes!.map((a) => ({
        attributeId: a.id,
        name: a.name,
        fieldType: a.fieldType,
        value: '',
        optionId: null,
      })),
      images: [],
    };
    TestBed.configureTestingModule({
      imports: [EntryForm],
      providers: [
        provideRouter([]),
        {
          provide: EntryService,
          useValue: { list: async () => testEntries, get: async () => entry },
        },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: async () => undefined, createOption },
        },
        {
          provide: ImageService,
          useValue: { discard: async () => undefined, onFilesDropped: () => () => undefined },
        },
      ],
    });
    const fixture = TestBed.createComponent(EntryForm);
    fixture.componentRef.setInput('id', '4');
    const settle = async () => {
      // Two rounds: loading and creating values take several microtasks.
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();

    const el = fixture.nativeElement as HTMLElement;
    /** Text field that belongs to the label with the given text. */
    const field = (label: string) => {
      const found = [...el.querySelectorAll('label')].find((l) => l.textContent?.trim() === label);
      return el.querySelector<HTMLInputElement>(`[id="${found?.htmlFor}"]`)!;
    };
    const focus = async (label: string) => {
      field(label).dispatchEvent(new Event('focus'));
      await settle();
    };
    const options = () => [...el.querySelectorAll<HTMLElement>('[role="option"]')];
    const choose = async (name: string) => {
      options()
        .find((o) => o.textContent?.trim() === name)!
        .dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
      await settle();
    };
    return { el, field, focus, options, choose };
  }

  it('suggests stored values in text fields', async () => {
    const { field, focus, options, choose } = await render(async () => undefined);
    await focus('Notiz');
    expect(options().map((o) => o.textContent?.trim())).toEqual(['lagert gut']);
    await choose('lagert gut');
    expect(field('Notiz').value).toBe('lagert gut');
  });

  it('creates a value of another type in the own column when it is chosen', async () => {
    const created: unknown[] = [];
    const { field, focus, options, choose } = await render(async (id, name) => {
      created.push([id, name]);
      return { id: 300, attributeId: id, name, usageCount: 0 };
    });
    await focus('Farbe');
    expect(options().map((o) => o.textContent?.trim())).toEqual(['Gelb', 'Rot', 'Unbenutzt']);
    await choose('Gelb');
    expect(created).toEqual([[20, 'Gelb']]);
    expect(field('Farbe').value).toBe('Gelb');
  });

  it('does not create a value the column already has', async () => {
    const created: unknown[] = [];
    const { field, focus, choose } = await render(async (...args) => created.push(args));
    await focus('Farbe');
    await choose('Rot');
    expect(created).toEqual([]);
    expect(field('Farbe').value).toBe('Rot');
  });

  it('restores the field when creating the value fails', async () => {
    const { el, field, focus, choose } = await render(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      throw new Error('Die Spalte existiert nicht mehr');
    });
    await focus('Farbe');
    await choose('Gelb');
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(el.textContent).toContain('Die Spalte existiert nicht mehr');
    expect(field('Farbe').value).toBe('');
  });
});
