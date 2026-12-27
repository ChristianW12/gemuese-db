import { TestBed } from '@angular/core/testing';
import { Combobox, ComboboxItem } from './combobox';

describe('Combobox', () => {
  // Already in the order of the suggestions; the fourth one is "Lila".
  const items: ComboboxItem[] = ['Blau', 'Gelb', 'Grün', 'Lila', 'Rot', 'Rot dunkel'].map(
    (name, i) => ({ id: i + 1, name }),
  );

  async function render(value: ComboboxItem | null = null) {
    TestBed.configureTestingModule({ imports: [Combobox] });
    const fixture = TestBed.createComponent(Combobox);
    fixture.componentRef.setInput('label', 'Farbe');
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('value', value);
    const created: string[] = [];
    fixture.componentInstance.create.subscribe((name) => created.push(name));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const field = el.querySelector<HTMLInputElement>('[role="combobox"]')!;
    const fire = async (target: HTMLElement, event: Event) => {
      target.dispatchEvent(event);
      await fixture.whenStable();
    };
    const press = async (...keys: string[]) => {
      for (const key of keys) {
        await fire(field, new KeyboardEvent('keydown', { key, cancelable: true }));
      }
    };
    const type = async (text: string) => {
      field.value = text;
      await fire(field, new Event('input'));
    };
    /** Text of the option aria-activedescendant points to; undefined if it does not exist. */
    const active = () =>
      el
        .querySelector(`[id="${field.getAttribute('aria-activedescendant')}"]`)
        ?.textContent?.trim();
    const isOpen = () => field.getAttribute('aria-expanded') === 'true';
    const selected = () => fixture.componentInstance.value()?.name;
    return { el, field, fire, press, type, active, isOpen, selected, created };
  }

  it('marks an existing option when focused again after a selection', async () => {
    const { field, fire, press, active, isOpen, selected } = await render();
    await fire(field, new Event('focus'));
    await press('ArrowDown', 'ArrowDown', 'ArrowDown');
    expect(active()).toBe('Lila');
    await press('Enter');
    expect(selected()).toBe('Lila');
    await fire(field, new Event('blur'));

    // Now "Lila" is the only suggestion left.
    await fire(field, new Event('focus'));
    expect(active()).toBe('Lila');
    await press('Enter');
    expect(isOpen()).toBe(false);
    expect(selected()).toBe('Lila');
  });

  it('marks the first option after clearing', async () => {
    const { el, field, fire, press, active, isOpen, selected } = await render(items[4]);
    await fire(field, new Event('focus'));
    await press('ArrowDown');
    expect(active()).toBe('Rot dunkel');

    const clear = el.querySelector<HTMLElement>('[aria-label="Auswahl entfernen"]')!;
    await fire(clear, new MouseEvent('mousedown', { cancelable: true }));
    expect(selected()).toBeUndefined();
    expect(isOpen()).toBe(true);
    expect(active()).toBe('Blau');
  });

  it('creates a new value with the keyboard', async () => {
    const { field, fire, press, type, active, isOpen, created } = await render();
    await fire(field, new Event('focus'));
    await type('Rot d');
    expect(active()).toBe('Rot dunkel');
    await press('ArrowDown');
    expect(active()).toBe('„Rot d“ neu anlegen');
    await press('Enter');
    expect(created).toEqual(['Rot d']);
    expect(isOpen()).toBe(false);
  });
});
