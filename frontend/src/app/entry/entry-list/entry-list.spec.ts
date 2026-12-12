import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EntryService, Summary } from '../entry.service';
import { EntryList } from './entry-list';

const tomato = { id: 1, name: 'Tomate' };
const apple = { id: 2, name: 'Apfel' };
const red = { id: 10, name: 'Rot' };
const yellow = { id: 11, name: 'Gelb' };

function summary(
  id: number,
  name: string,
  variety: Summary['variety'],
  color: Summary['color'],
): Summary {
  return { id, name, variety, genus: null, color, coverUrl: '', imageCount: 0, updatedAt: '' };
}

const entries: Summary[] = [
  summary(1, 'Ochsenherz', tomato, red),
  summary(2, 'Goldene Königin', tomato, yellow),
  summary(3, 'Boskoop', apple, red),
];

describe('EntryList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EntryList],
      providers: [
        provideRouter([]),
        // Replaces the Wails bindings with fixed test data.
        { provide: EntryService, useValue: { list: () => Promise.resolve(entries) } },
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(EntryList);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el };
  }

  const cardNames = (el: HTMLElement) =>
    [...el.querySelectorAll('ul.grid li p:first-child')].map((p) => p.textContent?.trim());

  /** Clicks the sidebar checkbox for a value, e.g. ("Farbe", "Rot"). */
  async function clickOption(
    fixture: Awaited<ReturnType<typeof render>>['fixture'],
    section: string,
    name: string,
  ) {
    const el = fixture.nativeElement as HTMLElement;
    const sectionEl = [...el.querySelectorAll('app-entry-filter-sidebar section')].find((s) =>
      s.querySelector('button')?.textContent?.includes(section),
    )!;
    const label = [...sectionEl.querySelectorAll('label')].find((l) =>
      l.textContent?.includes(name),
    )!;
    label.querySelector('input')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows all entries and the total count', async () => {
    const { el } = await render();
    expect(cardNames(el)).toHaveLength(3);
    expect(el.querySelector('h1')?.textContent).toContain('3');
  });

  it('adds a filter from the sidebar and removes it via the chip', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Farbe', 'Rot');
    expect(cardNames(el)).toEqual(['Ochsenherz', 'Boskoop']);
    expect(el.querySelector('h1')?.textContent).toContain('2 von 3');

    const chip = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Filter Farbe: Rot entfernen"]',
    )!;
    chip.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cardNames(el)).toHaveLength(3);
  });

  it('combines OR within a field and AND across fields', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Farbe', 'Rot');
    await clickOption(fixture, 'Farbe', 'Gelb');
    expect(cardNames(el)).toHaveLength(3);

    await clickOption(fixture, 'Sorte', 'Apfel');
    expect(cardNames(el)).toEqual(['Boskoop']);
  });

  it('applies the search on top of the filters', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Sorte', 'Tomate');
    const search = el.querySelector<HTMLInputElement>('input[aria-label="Einträge durchsuchen"]')!;
    search.value = 'gold';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cardNames(el)).toEqual(['Goldene Königin']);
  });

  it('shows an empty state with reset when nothing matches', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Sorte', 'Apfel');
    await clickOption(fixture, 'Farbe', 'Gelb');
    expect(cardNames(el)).toHaveLength(0);
    expect(el.textContent).toContain('Keine Einträge für die gewählten Filter gefunden.');

    const reset = [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Filter zurücksetzen',
    );
    reset[reset.length - 1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cardNames(el)).toHaveLength(3);
  });
});
