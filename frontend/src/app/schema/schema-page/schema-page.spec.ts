import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { testTypes } from '../../entry/entry-list/entry-list.test-data';
import { SchemaService } from '../schema.service';
import { SchemaPage } from './schema-page';

describe('SchemaPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SchemaPage],
      providers: [
        // Replace the Wails bindings with fixed test data (Kartoffel, Tomate).
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: () => Promise.resolve() },
        },
      ],
    }).compileComponents();
  });

  /** Renders the page, optionally with ?art=<id>, and returns the name of the opened type. */
  async function openedType(art?: string): Promise<string | undefined> {
    const fixture = TestBed.createComponent(SchemaPage);
    if (art !== undefined) fixture.componentRef.setInput('art', art);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return el.querySelector('section h2')?.textContent?.trim();
  }

  it('opens the first type by default', async () => {
    expect(await openedType()).toBe('Kartoffel');
  });

  it('opens the type given as ?art=<id>', async () => {
    expect(await openedType('1')).toBe('Tomate');
  });

  it('falls back to the first type for an unknown id', async () => {
    expect(await openedType('99')).toBe('Kartoffel');
    expect(await openedType('abc')).toBe('Kartoffel');
  });
});
