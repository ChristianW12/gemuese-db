import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '../../shared/toast/toast.service';
import { LabelService, SheetFormatInput } from '../label.service';
import { settle, testFormats } from '../label.test-data';
import { SheetFormatPage } from './sheet-format-page';

describe('SheetFormatPage', () => {
  async function render() {
    const labels = {
      formats: signal(testFormats),
      load: () => Promise.resolve(),
      createFormat: vi.fn((input: SheetFormatInput) =>
        Promise.resolve({ ...input, id: 9, templateCount: 0 }),
      ),
      updateFormat: vi.fn((id: number, input: SheetFormatInput) =>
        Promise.resolve({ ...input, id, templateCount: 2 }),
      ),
    };
    TestBed.configureTestingModule({
      imports: [SheetFormatPage],
      providers: [provideRouter([]), { provide: LabelService, useValue: labels }],
    });
    const fixture = TestBed.createComponent(SheetFormatPage);
    const update = () => settle(fixture);
    await update();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
    const type = async (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`#format-${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await update();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await update();
    };
    return { page: fixture.componentInstance, el, labels, update, button, type, submit };
  }

  it('edits a format and accepts a decimal comma', async () => {
    const { el, labels, type, submit } = await render();
    expect(el.textContent).toContain('Wird von 2 Vorlagen verwendet');
    await type('labelWidth', '63,5');
    await submit();
    expect(labels.updateFormat).toHaveBeenCalledTimes(1);
    expect(labels.updateFormat.mock.calls[0][0]).toBe(1);
    expect(labels.updateFormat.mock.calls[0][1]).toMatchObject({ name: '3 x 8', labelWidth: 63.5 });
  });

  it('explains a grid that does not fit and does not save it', async () => {
    const { el, labels, button, type, submit } = await render();
    await type('marginLeft', '100');
    await type('marginRight', '50');
    expect(el.querySelector('form [role="alert"]')?.textContent).toContain(
      '220 mm von 210 mm Breite',
    );
    expect(button('Speichern').disabled).toBe(true);
    await submit();
    expect(labels.updateFormat).not.toHaveBeenCalled();
  });

  it('creates a new format with 60 x 40 mm and 10 mm margins', async () => {
    const { el, labels, update, button, type, submit } = await render();
    button('Neues Format').click();
    await update();
    expect(el.textContent).toContain('3 x 6 = 18 Etiketten pro Seite');
    await type('name', 'Eigenes');
    await submit();
    expect(labels.createFormat).toHaveBeenCalledTimes(1);
    expect(labels.createFormat.mock.calls[0][0]).toMatchObject({
      name: 'Eigenes',
      labelWidth: 60,
      labelHeight: 40,
      marginTop: 10,
      marginLeft: 10,
      marginRight: 10,
      marginBottom: 10,
      cutMarks: true,
    });
  });

  it('swaps width and height when toggling orientation', async () => {
    const { el, update, button } = await render();
    button('Hoch-/Querformat tauschen').click();
    await update();
    expect(el.querySelector<HTMLInputElement>('#format-labelWidth')!.value).toBe('37');
    expect(el.querySelector<HTMLInputElement>('#format-labelHeight')!.value).toBe('70');
  });

  it('only allows deleting unused formats', async () => {
    const { update, button } = await render();
    expect(button('Löschen').disabled).toBe(true);
    button('Zum Ausschneiden').click();
    await update();
    expect(button('Löschen').disabled).toBe(false);
  });

  describe('with unsaved changes', () => {
    beforeEach(() => {
      // jsdom may not implement the methods of <dialog>.
      HTMLDialogElement.prototype.showModal = vi.fn();
      // In browsers the close event follows after the click handler.
      HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        queueMicrotask(() => this.dispatchEvent(new Event('close')));
      });
    });

    /** Changes the name of the first format and returns a helper to answer the dialog. */
    async function renderChanged() {
      const page = await render();
      const nameField = page.el.querySelector<HTMLInputElement>('#format-name')!;
      const answer = async (text: 'Abbrechen' | 'Verwerfen') => {
        const dialog = [...page.el.querySelectorAll('dialog')].find((d) =>
          d.textContent?.includes('Änderungen verwerfen?'),
        )!;
        [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click();
        await page.update();
      };
      await page.type('name', 'Entwurf');
      return { ...page, nameField, answer };
    }

    it.each([
      ['Zum Ausschneiden', 'Zum Ausschneiden'],
      ['Neues Format', ''],
    ])('asks before opening "%s"', async (target, expectedName) => {
      const { update, button, nameField, answer } = await renderChanged();
      button(target).click();
      await update();
      expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
      await answer('Abbrechen');
      expect(nameField.value).toBe('Entwurf');

      button(target).click();
      await update();
      await answer('Verwerfen');
      expect(nameField.value).toBe(expectedName);
    });

    it('asks before leaving the page', async () => {
      const { page, answer } = await renderChanged();
      const stay = page.canLeave();
      await answer('Abbrechen');
      expect(await stay).toBe(false);

      const leave = page.canLeave();
      await answer('Verwerfen');
      expect(await leave).toBe(true);
    });

    it('does not ask after saving', async () => {
      const { page, submit } = await renderChanged();
      await submit();
      expect(page.canLeave()).toBe(true);
    });
  });

  it('keeps Save disabled until changed and shows a toast after saving', async () => {
    const { button, type, submit } = await render();
    const toast = TestBed.inject(ToastService);
    expect(button('Speichern').disabled).toBe(true);

    await type('labelWidth', '65');
    expect(button('Speichern').disabled).toBe(false);

    await submit();
    expect(button('Speichern').disabled).toBe(true);
    expect(toast.toasts().map((t) => t.title)).toContain('Bogenformat „3 x 8“ gespeichert');
  });
});
