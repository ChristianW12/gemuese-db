import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { EntryService } from '../entry.service';
import { EntryList } from './entry-list';
import { EntryListState } from './entry-list-state';
import { testEntries, testTypes } from './entry-list.test-data';

describe('EntryList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EntryList],
      providers: [
        provideRouter([]),
        // Replace the Wails bindings with fixed test data.
        { provide: EntryService, useValue: { list: () => Promise.resolve(testEntries) } },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: () => Promise.resolve() },
        },
      ],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(EntryList);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  async function settle(fixture: ComponentFixture<EntryList>) {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const cardNames = (el: HTMLElement) =>
    [...el.querySelectorAll('ul.grid li p:first-child > span:first-child')].map((s) =>
      s.textContent?.trim(),
    );

  const cardTitles = (el: HTMLElement) =>
    [...el.querySelectorAll('ul.grid li p:first-child')].map((p) =>
      [...p.children].map((c) => c.textContent?.trim()).join(' '),
    );

  const sectionTitles = (el: HTMLElement) =>
    [...el.querySelectorAll('app-entry-filter-sidebar section > button .truncate')].map((s) =>
      s.textContent?.trim(),
    );

  /** Clicks the sidebar checkbox of a value, e.g. ("Farbe", "Rot"). */
  async function clickOption(fixture: ComponentFixture<EntryList>, section: string, label: string) {
    const el = fixture.nativeElement as HTMLElement;
    const sectionEl = [...el.querySelectorAll('app-entry-filter-sidebar section')].find(
      (s) => s.querySelector('button .truncate')?.textContent?.trim() === section,
    )!;
    const option = [...sectionEl.querySelectorAll('label')].find(
      (l) => l.querySelector('.flex-1')?.textContent?.trim() === label,
    )!;
    option.querySelector('input')!.click();
    await settle(fixture);
  }

  it('shows all entries, the total count and only the type section', async () => {
    const { el } = await render();
    expect(cardNames(el)).toEqual(['Afra', 'Goldene Königin', 'Linda', 'Ochsenherz']);
    expect(el.querySelector('h1')?.textContent).toContain('4');
    expect(sectionTitles(el)).toEqual(['Art']);
    expect(el.textContent).toContain('Art wählen, um nach deren Eigenschaften zu filtern');
  });

  it('shows the columns of a selected type and filters by them', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Art', 'Tomate');
    expect(cardNames(el)).toEqual(['Goldene Königin', 'Ochsenherz']);
    expect(el.querySelector('h1')?.textContent).toContain('2 von 4');
    expect(sectionTitles(el)).toEqual(['Art', 'Farbe', 'Veredelt']);

    await clickOption(fixture, 'Farbe', 'Rot');
    expect(cardNames(el)).toEqual(['Ochsenherz']);

    el.querySelector<HTMLButtonElement>(
      'button[aria-label="Filter Farbe: Rot entfernen"]',
    )!.click();
    await settle(fixture);
    expect(cardNames(el)).toEqual(['Goldene Königin', 'Ochsenherz']);
  });

  it('drops the column filters when the type is deselected', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Art', 'Tomate');
    await clickOption(fixture, 'Farbe', 'Rot');
    await clickOption(fixture, 'Art', 'Tomate');
    expect(cardNames(el)).toHaveLength(4);
    expect(el.querySelectorAll('button[aria-label^="Filter "]')).toHaveLength(0);
  });

  it('applies the search on top of the filters', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Art', 'Tomate');
    const search = el.querySelector<HTMLInputElement>('input[aria-label="Einträge durchsuchen"]')!;
    search.value = 'gold';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(cardNames(el)).toEqual(['Goldene Königin']);
  });

  it('shows the number next to the name on cards and finds entries by number', async () => {
    const { fixture, el } = await render();
    expect(cardTitles(el)).toEqual(['Afra', 'Goldene Königin', 'Linda | K-04', 'Ochsenherz']);

    const search = el.querySelector<HTMLInputElement>('input[aria-label="Einträge durchsuchen"]')!;
    search.value = 'K-04';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    expect(cardNames(el)).toEqual(['Linda']);
    expect(cardTitles(el)).toEqual(['Linda | K-04']);
  });

  /** Moves the availability slider (0 = Nicht verfügbar, 1 = Verfügbar, 2 = Alle). */
  async function moveSlider(fixture: ComponentFixture<EntryList>, index: number) {
    const slider = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      'input[type="range"]',
    )!;
    slider.value = String(index);
    slider.dispatchEvent(new Event('input'));
    await settle(fixture);
  }

  it('shows a check or a cross on every card', async () => {
    const { el } = await render();
    const icons = [...el.querySelectorAll('ul.grid svg[role="img"]')].map((i) =>
      i.getAttribute('aria-label'),
    );
    // Cards are sorted by name; only Linda is not available.
    expect(icons).toEqual(['Verfügbar', 'Verfügbar', 'Nicht verfügbar', 'Verfügbar']);
  });

  it('filters by availability with the slider', async () => {
    const { fixture, el } = await render();
    // Default position: all entries.
    expect((el.querySelector('input[type="range"]') as HTMLInputElement).value).toBe('2');

    await moveSlider(fixture, 1);
    expect(cardNames(el)).toEqual(['Afra', 'Goldene Königin', 'Ochsenherz']);
    expect(el.querySelector('h1')?.textContent).toContain('3 von 4');

    await moveSlider(fixture, 0);
    expect(cardNames(el)).toEqual(['Linda']);

    await moveSlider(fixture, 2);
    expect(cardNames(el)).toHaveLength(4);
  });

  it('combines the slider with the sidebar filters and resets both', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Art', 'Kartoffel');
    await moveSlider(fixture, 0);
    expect(cardNames(el)).toEqual(['Linda']);

    // Nothing matches an unavailable tomato; the reset button restores everything.
    await clickOption(fixture, 'Art', 'Kartoffel');
    await clickOption(fixture, 'Art', 'Tomate');
    expect(cardNames(el)).toHaveLength(0);
    expect(el.textContent).toContain('Keine Einträge für die gewählten Filter gefunden.');
    const reset = [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Filter zurücksetzen',
    );
    reset[reset.length - 1].click();
    await settle(fixture);
    expect(cardNames(el)).toHaveLength(4);
    expect((el.querySelector('input[type="range"]') as HTMLInputElement).value).toBe('2');
  });

  it('shows the reset button next to the slider only while a filter is active', async () => {
    const { fixture, el } = await render();
    const resetButtons = () =>
      [...el.querySelectorAll('button')].filter(
        (b) => b.textContent?.trim() === 'Filter zurücksetzen',
      );
    expect(resetButtons()).toHaveLength(0);

    await moveSlider(fixture, 1);
    expect(resetButtons()).toHaveLength(1);

    resetButtons()[0].click();
    await settle(fixture);
    expect(resetButtons()).toHaveLength(0);
    expect(cardNames(el)).toHaveLength(4);
  });

  it('keeps search and filters when the page is left and opened again', async () => {
    const first = await render();
    await clickOption(first.fixture, 'Art', 'Tomate');
    await moveSlider(first.fixture, 1);
    const search = first.el.querySelector<HTMLInputElement>(
      'input[aria-label="Einträge durchsuchen"]',
    )!;
    search.value = 'ochsen';
    search.dispatchEvent(new Event('input'));
    await settle(first.fixture);
    expect(cardNames(first.el)).toEqual(['Ochsenherz']);
    // Leaving the page destroys the component, e.g. when an entry is opened.
    first.fixture.destroy();

    const { el } = await render();
    expect(cardNames(el)).toEqual(['Ochsenherz']);
    expect(
      el.querySelector<HTMLInputElement>('input[aria-label="Einträge durchsuchen"]')!.value,
    ).toBe('ochsen');
    expect((el.querySelector('input[type="range"]') as HTMLInputElement).value).toBe('1');
    expect(el.querySelector('button[aria-label="Filter Art: Tomate entfernen"]')).not.toBeNull();
  });

  it('does not fail when the page is left before the list is loaded', async () => {
    TestBed.inject(EntryListState).scrollTop.set(200);
    const fixture = TestBed.createComponent(EntryList);
    const loading = fixture.componentInstance.ngOnInit();
    fixture.destroy();
    await expect(loading).resolves.toBeUndefined();
  });

  it('clears the search with the keyboard and focuses the field again', async () => {
    const { fixture, el } = await render();
    const search = el.querySelector<HTMLInputElement>('input[aria-label="Einträge durchsuchen"]')!;
    search.value = 'gold';
    search.dispatchEvent(new Event('input'));
    await settle(fixture);
    // Enter and Space only fire click, no mousedown.
    el.querySelector<HTMLButtonElement>('button[aria-label="Suche leeren"]')!.click();
    await settle(fixture);
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
  });

  it('shows an empty state with reset when nothing matches', async () => {
    const { fixture, el } = await render();
    await clickOption(fixture, 'Art', 'Tomate');
    await clickOption(fixture, 'Farbe', 'Rot');
    await clickOption(fixture, 'Veredelt', 'Nein');
    expect(cardNames(el)).toHaveLength(0);
    expect(el.textContent).toContain('Keine Einträge für die gewählten Filter gefunden.');

    const reset = [...el.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Filter zurücksetzen',
    );
    reset[reset.length - 1].click();
    await settle(fixture);
    expect(cardNames(el)).toHaveLength(4);
  });
});
