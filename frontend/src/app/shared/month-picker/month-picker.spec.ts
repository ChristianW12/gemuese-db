import { TestBed } from '@angular/core/testing';
import { MonthPicker } from './month-picker';

describe('MonthPicker', () => {
  it('shows the stored months and toggles them', async () => {
    TestBed.configureTestingModule({ imports: [MonthPicker] });
    const fixture = TestBed.createComponent(MonthPicker);
    fixture.componentRef.setInput('label', 'Aussaat');
    fixture.componentRef.setInput('value', '1,12');
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const boxes = [...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    const checked = () => boxes.filter((b) => b.checked).map((b) => b.getAttribute('aria-label'));
    expect(boxes).toHaveLength(12);
    expect(checked()).toEqual(['Januar', 'Dezember']);

    boxes[10].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('1,11,12');
    expect(el.textContent).toContain('November–Januar');

    for (const i of [0, 10, 11]) boxes[i].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.value()).toBe('');
    expect(checked()).toEqual([]);
    expect(el.textContent).toContain('Kein Monat gewählt');
  });
});
