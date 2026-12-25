import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
    return { el, labels, update, button, type, submit };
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
    await type('labelWidth', '80');
    expect(el.querySelector('form [role="alert"]')?.textContent).toContain('240 mm breit');
    expect(button('Speichern').disabled).toBe(true);
    await submit();
    expect(labels.updateFormat).not.toHaveBeenCalled();
  });

  it('creates a new format', async () => {
    const { labels, update, button, type, submit } = await render();
    button('Neues Format').click();
    await update();
    await type('name', 'Eigenes');
    await submit();
    expect(labels.createFormat).toHaveBeenCalledTimes(1);
    expect(labels.createFormat.mock.calls[0][0].name).toBe('Eigenes');
  });

  it('only allows deleting unused formats', async () => {
    const { update, button } = await render();
    expect(button('Löschen').disabled).toBe(true);
    button('Zum Ausschneiden').click();
    await update();
    expect(button('Löschen').disabled).toBe(false);
  });
});
