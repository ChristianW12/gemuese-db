import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { testTypes } from '../../entry/entry-list/entry-list.test-data';
import { SchemaService } from '../../schema/schema.service';
import { LabelService, Template } from '../label.service';
import { settle, testFormats, testTemplates } from '../label.test-data';
import { TemplateList } from './template-list';

describe('TemplateList', () => {
  async function render(templates: Template[]) {
    const labels = {
      templates: signal(templates),
      formats: signal(testFormats),
      load: () => Promise.resolve(),
      duplicateTemplate: vi.fn(() => Promise.resolve()),
      deleteTemplate: vi.fn(() => Promise.resolve()),
    };
    TestBed.configureTestingModule({
      imports: [TemplateList],
      providers: [
        provideRouter([]),
        { provide: LabelService, useValue: labels },
        {
          provide: SchemaService,
          useValue: { types: signal(testTypes), load: () => Promise.resolve() },
        },
      ],
    });
    const fixture = TestBed.createComponent(TemplateList);
    const update = () => settle(fixture);
    await update();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
    return { el, labels, update, button };
  }

  it('shows format, types and default of every template', async () => {
    const { el } = await render([
      ...testTemplates,
      { ...testTemplates[1], id: 3, name: 'Verwaist', plantTypeIds: [], defaultForTypeIds: [] },
    ]);
    const rows = [...el.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(rows[0]).toContain('Alle Arten · 3 x 8');
    expect(rows[1]).toContain('Tomate · 3 x 8');
    expect(rows[1]).toContain('Standard für Tomate');
    expect(rows[2]).toContain('Keiner Art zugeordnet');
  });

  it('duplicates directly, but asks before deleting', async () => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    const { el, labels, update, button } = await render(testTemplates);

    button('Duplizieren').click();
    await update();
    expect(labels.duplicateTemplate).toHaveBeenCalledExactlyOnceWith(1);

    button('Löschen').click();
    await update();
    expect(labels.deleteTemplate).not.toHaveBeenCalled();
    expect(el.querySelector('dialog')?.textContent).toContain('„Alle“ wird endgültig gelöscht');
    el.querySelector<HTMLButtonElement>('dialog button:last-child')!.click();
    await update();
    expect(labels.deleteTemplate).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('offers to create the first template', async () => {
    const { el } = await render([]);
    expect(el.textContent).toContain('Erste Vorlage anlegen');
  });
});
