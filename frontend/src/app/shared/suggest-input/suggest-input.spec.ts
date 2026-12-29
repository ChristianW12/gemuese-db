import { TestBed } from '@angular/core/testing';
import { SuggestInput } from './suggest-input';

describe('SuggestInput', () => {
  async function render() {
    TestBed.configureTestingModule({ imports: [SuggestInput] });
    const fixture = TestBed.createComponent(SuggestInput);
    fixture.componentRef.setInput('suggestions', [
      { name: 'Farbe', hint: 'Auswahl bei Tomate' },
      { name: 'Kochtyp' },
    ]);
    const picked: string[] = [];
    fixture.componentInstance.picked.subscribe((s) => picked.push(s.name));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const field = el.querySelector('input')!;
    const fire = async (event: Event) => {
      field.dispatchEvent(event);
      await fixture.whenStable();
      return event;
    };
    const press = (key: string) => fire(new KeyboardEvent('keydown', { key, cancelable: true }));
    const type = (text: string) => {
      field.value = text;
      return fire(new Event('input'));
    };
    const options = () =>
      [...el.querySelectorAll('[role="option"] span:first-child')].map((o) => o.textContent);
    return { fixture, fire, press, type, options, picked };
  }

  it('shows all suggestions on focus and filters them while typing', async () => {
    const { fire, type, options } = await render();
    expect(options()).toEqual([]);
    await fire(new Event('focus'));
    expect(options()).toEqual(['Farbe', 'Kochtyp']);
    await type('far');
    expect(options()).toEqual(['Farbe']);
  });

  it('keeps free text and lets Enter submit the form', async () => {
    const { fixture, fire, press, type, picked } = await render();
    await type('Far');
    const enter = await press('Enter');
    expect(enter.defaultPrevented).toBe(false);
    await fire(new Event('blur'));
    expect(fixture.componentInstance.value()).toBe('Far');
    expect(picked).toEqual([]);
  });

  it('takes the marked suggestion with Enter', async () => {
    const { fixture, press, type, options, picked } = await render();
    await type('far');
    await press('ArrowDown');
    const enter = await press('Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.value()).toBe('Farbe');
    expect(picked).toEqual(['Farbe']);
    expect(options()).toEqual([]);
  });

  it('shows everything in a table cell until something is typed', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { fixture, fire, press, type, options } = await render();
    const list = () => (fixture.nativeElement as HTMLElement).querySelector('ul');
    fixture.componentRef.setInput('cellClass', 'w-full');
    fixture.componentRef.setInput('announceNew', true);
    fixture.componentRef.setInput('value', 'Farbe');
    await fire(new Event('focus'));
    expect(options()).toEqual(['Farbe', 'Kochtyp']);
    expect(list()?.classList).toContain('fixed');

    await type('koch');
    expect(options()).toEqual(['Kochtyp']);
    expect(list()?.textContent).toContain('„koch“ wird neu angelegt');

    // Other spelling of a known value: nothing new.
    await type('KOCHTYP');
    expect(list()?.textContent).not.toContain('neu angelegt');

    // After closing, a click shows everything again.
    await press('Escape');
    expect(list()).toBeNull();
    await fire(new Event('click'));
    expect(options()).toEqual(['Farbe', 'Kochtyp']);
  });
});
