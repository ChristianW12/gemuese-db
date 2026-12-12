import { TestBed } from '@angular/core/testing';
import type { ActiveFilter } from '../entry-filter';
import { ActiveFilterChips } from './active-filter-chips';

const filters: ActiveFilter[] = [
  { sectionId: 'type', key: '1', label: 'Art: Tomate' },
  { sectionId: 'attr:10', key: '100', label: 'Farbe: Rot' },
];

describe('ActiveFilterChips', () => {
  /** Renders the chips; with tooNarrow the chip line pretends not to fit. */
  async function render(tooNarrow: boolean) {
    const fixture = TestBed.createComponent(ActiveFilterChips);
    fixture.componentRef.setInput('filters', filters);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    // The test environment has no layout, so the widths are faked.
    const box = el.querySelector<HTMLElement>('div')!;
    Object.defineProperty(box, 'scrollWidth', { value: tooNarrow ? 500 : 100 });
    Object.defineProperty(box, 'clientWidth', { value: 100 });
    fixture.componentRef.setInput('filters', [...filters]);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el };
  }

  const moreButton = (el: HTMLElement) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Alle Filter'));

  it('shows no extra button while all chips fit', async () => {
    const { el } = await render(false);
    expect(moreButton(el)).toBeUndefined();
  });

  it('opens a panel with every filter when the chips do not fit', async () => {
    const { fixture, el } = await render(true);
    const more = moreButton(el)!;
    expect(more.textContent).toContain('Alle Filter (2)');

    more.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const panel = el.querySelector('[role="dialog"]')!;
    expect([...panel.querySelectorAll('li span')].map((s) => s.textContent?.trim())).toEqual([
      'Art: Tomate',
      'Farbe: Rot',
    ]);

    // Removing a filter from the panel reports it to the list.
    const removed: ActiveFilter[] = [];
    fixture.componentInstance.remove.subscribe((f) => removed.push(f));
    panel
      .querySelector<HTMLButtonElement>('button[aria-label="Filter Farbe: Rot entfernen"]')!
      .click();
    expect(removed).toEqual([filters[1]]);

    // A click outside closes the panel.
    document.body.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });
});
