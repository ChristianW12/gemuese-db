import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ImageService } from '../../image/image.service';
import { SchemaService } from '../../schema/schema.service';
import { ToastService } from '../../shared/toast/toast.service';
import { testEntries, testTypes } from '../entry-list/entry-list.test-data';
import { EntryService, Input } from '../entry.service';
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
    const update = vi.fn(async (id: number, input: Input) => ({ id, name: input.name }));
    TestBed.configureTestingModule({
      imports: [EntryForm],
      providers: [
        provideRouter([]),
        {
          provide: EntryService,
          useValue: { list: async () => testEntries, get: async () => entry, update },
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
    return { fixture, el, field, focus, options, choose, settle, update };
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

  describe('saving with Ctrl+S while a select field is being edited', () => {
    /** Types into the focused select field and presses Ctrl+S without leaving it. */
    async function typeAndSave(
      { field, settle }: Awaited<ReturnType<typeof render>>,
      label: string,
      text: string,
    ) {
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      field(label).focus();
      field(label).value = text;
      field(label).dispatchEvent(new Event('input'));
      await settle();
      field(label).dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }),
      );
      await settle();
    }

    it('takes over the typed value', async () => {
      const form = await render(async () => undefined);
      await typeAndSave(form, 'Farbe', 'rot');
      expect(form.update).toHaveBeenCalledTimes(1);
      expect(form.update.mock.calls[0][1].values).toContainEqual({
        attributeId: 20,
        value: '',
        optionId: 200,
      });
    });

    it('waits until a value of another type is created', async () => {
      const form = await render(async (id, name) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { id: 300, attributeId: id, name, usageCount: 0 };
      });
      await typeAndSave(form, 'Farbe', 'Gelb');
      expect(form.update).not.toHaveBeenCalled();
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(form.update).toHaveBeenCalledTimes(1);
      expect(form.update.mock.calls[0][1].values).toContainEqual({
        attributeId: 20,
        value: '',
        optionId: 300,
      });
    });

    it('does not save when creating the value fails', async () => {
      const form = await render(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        throw new Error('Die Spalte existiert nicht mehr');
      });
      await typeAndSave(form, 'Farbe', 'Gelb');
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(form.update).not.toHaveBeenCalled();
      expect(form.el.textContent).toContain('Die Spalte existiert nicht mehr');
      expect(form.el.textContent).not.toContain('Wird gespeichert');
    });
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
      const { fixture } = await render(async () => undefined);
      expect(fixture.componentInstance.canLeave()).toBe(true);
    });

    it('asks when there are unsaved changes and stays on cancel', async () => {
      const { fixture, el, settle } = await render(async () => undefined);
      const nameInput = el.querySelector<HTMLInputElement>('#name')!;
      nameInput.value = 'Geändert';
      nameInput.dispatchEvent(new Event('input'));
      await settle();

      const stay = fixture.componentInstance.canLeave();
      expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
      const cancel = [...el.querySelectorAll<HTMLButtonElement>('dialog button')].find(
        (b) => b.textContent?.trim() === 'Abbrechen',
      )!;
      cancel.click();
      expect(await stay).toBe(false);
    });

    it('leaves after confirming', async () => {
      const { fixture, el, settle } = await render(async () => undefined);
      const nameInput = el.querySelector<HTMLInputElement>('#name')!;
      nameInput.value = 'Geändert';
      nameInput.dispatchEvent(new Event('input'));
      await settle();

      HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        queueMicrotask(() => this.dispatchEvent(new Event('close')));
      });
      const leave = fixture.componentInstance.canLeave();
      const confirm = [...el.querySelectorAll<HTMLButtonElement>('dialog button')].find(
        (b) => b.textContent?.trim() === 'Verwerfen',
      )!;
      confirm.click();
      expect(await leave).toBe(true);
    });
  });

  it('keeps Save disabled until changed and shows a toast after saving', async () => {
    const { el, settle, update } = await render(async () => undefined);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const toast = TestBed.inject(ToastService);
    const saveButton = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(saveButton.disabled).toBe(true);

    const nameInput = el.querySelector<HTMLInputElement>('#name')!;
    nameInput.value = 'Linda neu';
    nameInput.dispatchEvent(new Event('input'));
    await settle();
    expect(saveButton.disabled).toBe(false);

    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(toast.toasts().map((t) => t.title)).toContain('Eintrag „Linda neu“ gespeichert');
  });
});
