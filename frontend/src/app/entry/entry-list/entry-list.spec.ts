import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { EntryService } from '../entry.service';
import { EntryList } from './entry-list';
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
    [...el.querySelectorAll('ul.grid li p:first-child')].map((p) => p.textContent?.trim());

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
