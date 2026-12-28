import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { testTypes } from '../../entry/entry-list/entry-list.test-data';
import { ToastService } from '../../shared/toast/toast.service';
import { SchemaService } from '../schema.service';
import { SchemaPage } from './schema-page';

describe('SchemaPage', () => {
  let created: unknown[][];

  beforeEach(async () => {
    created = [];
    await TestBed.configureTestingModule({
      imports: [SchemaPage],
      providers: [
        // Replace the Wails bindings with fixed test data (Kartoffel, Tomate).
        {
          provide: SchemaService,
          useValue: {
            types: signal(testTypes),
            load: () => Promise.resolve(),
            createAttribute: async (...args: unknown[]) => {
              created.push(args);
              return { id: 99, fieldType: args[2] };
            },
          },
        },
      ],
    }).compileComponents();
  });

  /** Renders the page, optionally with ?art=<id>, and returns the name of the opened type. */
  async function openedType(art?: string): Promise<string | undefined> {
    const fixture = TestBed.createComponent(SchemaPage);
    if (art !== undefined) fixture.componentRef.setInput('art', art);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return el.querySelector('section h2')?.textContent?.trim();
  }

  it('opens the first type by default', async () => {
    expect(await openedType()).toBe('Kartoffel');
  });

  it('opens the type given as ?art=<id>', async () => {
    expect(await openedType('1')).toBe('Tomate');
  });

  it('falls back to the first type for an unknown id', async () => {
    expect(await openedType('99')).toBe('Kartoffel');
    expect(await openedType('abc')).toBe('Kartoffel');
  });

  /** Opens "Tomate" (Farbe, Veredelt) and returns helpers for the "new column" form. */
  async function columnForm() {
    const fixture = TestBed.createComponent(SchemaPage);
    fixture.componentRef.setInput('art', '1');
    await fixture.whenStable();
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '#new-attr-name',
    )!;
    const form = field.closest('form')!;
    const type = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const submit = async () => {
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    };
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    return { fixture, form, type, submit, button };
  }

  it('rejects a column the type already has', async () => {
    const { form, type, submit, button } = await columnForm();
    await type(' farbe ');
    expect(button.disabled).toBe(true);
    expect(form.textContent).toContain('bereits');
    await submit();
    expect(created).toEqual([]);
  });

  it('suggests columns of other types and takes over their field type', async () => {
    const { fixture, form, type, submit } = await columnForm();
    await type('not');
    const options = form.querySelectorAll<HTMLElement>('[role="option"]');
    expect([...options].map((o) => o.textContent?.trim())).toEqual([
      expect.stringContaining('Notiz'),
    ]);
    options[0].dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    await fixture.whenStable();
    await submit();
    expect(created).toEqual([[1, 'Notiz', 'text']]);
  });

  it('uses the known spelling and warns about another field type', async () => {
    const { form, type, submit } = await columnForm();
    await type('notiz');
    expect(form.textContent).toContain('Text bei Kartoffel');
    expect(form.textContent).toContain('Der gewählte Feldtyp weicht davon ab.');
    await submit();
    expect(created).toEqual([[1, 'Notiz', 'select']]);
  });

  describe('sorting columns', () => {
    /** Opens "Kartoffel" (Farbe, Kochtyp, Notiz) with a backend that takes 20 ms to save. */
    async function render() {
      const types = signal(testTypes);
      const reorderAttributes = vi.fn(async (typeId: number, ids: number[]) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        types.update((list) =>
          list.map((t) =>
            t.id === typeId
              ? { ...t, attributes: ids.map((id) => t.attributes!.find((a) => a.id === id)!) }
              : t,
          ),
        );
      });
      TestBed.overrideProvider(SchemaService, {
        useValue: { types, load: () => Promise.resolve(), reorderAttributes },
      });
      const fixture = TestBed.createComponent(SchemaPage);
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const handle = el.querySelector<HTMLElement>('[aria-label="„Notiz“ ziehen zum Sortieren"]')!;
      const press = () =>
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }));
      const saved = async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        await fixture.whenStable();
      };
      return { fixture, handle, press, saved, reorderAttributes };
    }

    it('ignores further moves until the new order is saved', async () => {
      const { press, saved, reorderAttributes } = await render();
      for (let i = 0; i < 6; i++) press();
      await saved();
      expect(reorderAttributes.mock.calls).toEqual([[2, [20, 22, 21]]]);
      expect(TestBed.inject(ToastService).toasts()).toEqual([]);

      press();
      await saved();
      expect(reorderAttributes.mock.calls[1]).toEqual([2, [22, 20, 21]]);
    });

    it('keeps the focus on the handle', async () => {
      const { handle, press, saved } = await render();
      handle.focus();
      press();
      await saved();
      expect(document.activeElement).toBe(handle);
    });

    it('does not fail when the page is left while saving', async () => {
      const { fixture, press, saved, reorderAttributes } = await render();
      const errors: unknown[] = [];
      const onError = (event: PromiseRejectionEvent) => errors.push(event.reason);
      window.addEventListener('unhandledrejection', onError);
      press();
      fixture.destroy();
      await saved();
      window.removeEventListener('unhandledrejection', onError);
      expect(reorderAttributes).toHaveBeenCalledTimes(1);
      expect(errors).toEqual([]);
    });
  });

  it('still allows completely new columns', async () => {
    const { type, submit, button } = await columnForm();
    const toast = TestBed.inject(ToastService);
    expect(button.disabled).toBe(true);
    await type('Wuchsform');
    expect(button.disabled).toBe(false);
    await submit();
    expect(created).toEqual([[1, 'Wuchsform', 'select']]);
    expect(toast.toasts().map((t) => t.title)).toContain('Spalte „Wuchsform“ hinzugefügt');
  });
});
