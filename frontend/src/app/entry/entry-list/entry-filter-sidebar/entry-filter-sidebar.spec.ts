import { TestBed } from '@angular/core/testing';
import { EntryFilterSidebar, SidebarSection } from './entry-filter-sidebar';

describe('EntryFilterSidebar', () => {
  it('clears the search of a long section with the keyboard', async () => {
    const section: SidebarSection = {
      id: 'type',
      title: 'Art',
      options: Array.from({ length: 11 }, (_, i) => ({ key: `${i}`, label: `Art ${i}`, count: 1 })),
      selected: new Set(),
    };
    const fixture = TestBed.createComponent(EntryFilterSidebar);
    fixture.componentRef.setInput('sections', [section]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const search = el.querySelector<HTMLInputElement>('input[aria-label="Art durchsuchen"]')!;
    search.value = '10';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelectorAll('li')).toHaveLength(1);

    // Enter and Space only fire click, no mousedown.
    el.querySelector<HTMLButtonElement>('button[aria-label="Art-Filter leeren"]')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('li')).toHaveLength(11);
    expect(document.activeElement).toBe(search);
  });
});
