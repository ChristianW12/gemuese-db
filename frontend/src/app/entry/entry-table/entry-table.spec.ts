import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SchemaService } from '../../schema/schema.service';
import { testEntries, testTypes } from '../entry-list/entry-list.test-data';
import { EntryService } from '../entry.service';
import { EntryTable } from './entry-table';
import { EntryTableState } from './entry-table-state';

const POTATO = 2;
const TOMATO = 1;

describe('EntryTable', () => {
  const listByType = vi.fn(async (typeId: number) =>
    testEntries
      .filter((e) => e.plantType.id === typeId)
      .map((e) => ({ ...e, description: `Text zu ${e.name}` })),
  );

  beforeEach(() => {
    listByType.mockClear();
    TestBed.configureTestingModule({
      imports: [EntryTable],
      providers: [
        provideRouter([]),
        { provide: EntryService, useValue: { listByType } },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: async () => undefined },
        },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(EntryTable);
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text,
      )!;
    const click = async (text: string) => {
      button(text).click();
      await settle();
    };
    /** Ticks or unticks a type in the open panel. */
    const pick = async (name: string) => {
      const label = [...el.querySelectorAll('[role="dialog"] label')].find((l) =>
        l.textContent?.includes(name),
      )!;
      label.querySelector('input')!.click();
      await settle();
    };
    const headings = () =>
      [...el.querySelectorAll('h2 span:first-of-type')].map((s) => s.textContent);
    return { fixture, el, settle, click, pick, headings };
  }

  it('shows one table for each chosen type', async () => {
    const { el, click, pick, headings } = await render();
    expect(el.textContent).toContain('Noch keine Art ausgewählt');

    await click('Arten auswählen');
    await pick('Tomate');
    await pick('Kartoffel');
    expect(headings()).toEqual(['Kartoffel', 'Tomate']);

    const [potato, tomato] = el.querySelectorAll('table');
    expect([...tomato.querySelectorAll('thead th')].map((h) => h.textContent?.trim())).toEqual([
      'Name',
      'Nummer',
      'Farbe',
      'Veredelt',
      'Verfügbar',
      'Beschreibung',
    ]);
    const linda = [...potato.querySelectorAll('tbody tr')][1];
    expect([...linda.children].map((c) => c.textContent?.trim())).toEqual([
      'Linda',
      'K-04',
      '–',
      '–',
      '–',
      expect.any(String), // the availability icon
      'Text zu Linda',
    ]);
    expect(tomato.textContent).toContain('Ja');

    await pick('Tomate');
    expect(headings()).toEqual(['Kartoffel']);
  });

  it('collapses and expands a table', async () => {
    TestBed.inject(EntryTableState).setShown([TOMATO, POTATO]);
    const { el, settle } = await render();
    const toggle = el.querySelector<HTMLButtonElement>('h2 button')!;
    toggle.click();
    await settle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('table')).toHaveLength(1);
    toggle.click();
    await settle();
    expect(el.querySelectorAll('table')).toHaveLength(2);
  });

  it('keeps the chosen and collapsed types when the page is left', async () => {
    const first = await render();
    await first.click('Arten auswählen');
    await first.click('Alle anzeigen');
    first.el.querySelector<HTMLButtonElement>('h2 button')!.click();
    first.fixture.destroy();

    listByType.mockClear();
    const second = await render();
    expect(second.headings()).toEqual(['Kartoffel', 'Tomate']);
    expect(second.el.querySelectorAll('table')).toHaveLength(1);
    // The rows are read again, because they may have been edited in the meantime.
    expect(listByType).toHaveBeenCalledTimes(2);
  });

  it('forgets types that no longer exist', async () => {
    const state = TestBed.inject(EntryTableState);
    state.setShown([TOMATO, 99]);
    await render();
    expect([...state.shown()]).toEqual([TOMATO]);
    expect(listByType).not.toHaveBeenCalledWith(99);
  });

  it('links to the edit page of the type', async () => {
    TestBed.inject(EntryTableState).setShown([TOMATO]);
    const { el } = await render();
    const link = el.querySelector('a[aria-label="Tomate bearbeiten"]')!;
    expect(link.getAttribute('href')).toBe('/tabelle/1/bearbeiten');
  });
});
