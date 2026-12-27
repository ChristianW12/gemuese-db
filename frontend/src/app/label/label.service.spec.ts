import { TestBed } from '@angular/core/testing';
import { getTransport, setTransport } from '@wailsio/runtime';
import { LabelPrintState } from './label-print-state';
import { LabelService } from './label.service';

describe('LabelService', () => {
  const originalTransport = getTransport();
  afterEach(() => setTransport(originalTransport));

  /** Remembers template 2 as preferred and in the first row; the others use 1 and automatic. */
  function setup(preferredId = 2) {
    const state = TestBed.inject(LabelPrintState);
    state.preferredTemplateId.set(preferredId);
    state.items.set([
      { key: 1, entryId: 1, count: 3, templateId: 2, imageIds: [11] },
      { key: 2, entryId: 2, count: 1, templateId: 1, imageIds: null },
      { key: 3, entryId: 3, count: 1, templateId: null, imageIds: null },
    ]);
    return { state, labels: TestBed.inject(LabelService) };
  }

  const templateIds = (state: LabelPrintState) => state.items().map((i) => i.templateId);

  it('forgets a deleted template before loading the list again', async () => {
    const { state, labels } = setup();
    // The first backend call deletes, all later ones load.
    const preferredAtCall: (number | null)[] = [];
    setTransport({
      call: () => {
        preferredAtCall.push(state.preferredTemplateId());
        return Promise.resolve(null);
      },
    });

    await labels.deleteTemplate(2);
    expect(preferredAtCall).toEqual([2, null, null]);
    expect(templateIds(state)).toEqual([null, 1, null]);
    // The rest of the row stays.
    expect(state.items()[0]).toMatchObject({ key: 1, entryId: 1, count: 3, imageIds: [11] });
  });

  it('keeps another preferred template when deleting', async () => {
    const { state, labels } = setup(1);
    setTransport({ call: () => Promise.resolve(null) });
    await labels.deleteTemplate(2);
    expect(state.preferredTemplateId()).toBe(1);
    expect(templateIds(state)).toEqual([null, 1, null]);
  });

  it('keeps the print selection when deleting fails', async () => {
    const { state, labels } = setup();
    setTransport({ call: () => Promise.reject(new Error('Fehler')) });
    await expect(labels.deleteTemplate(2)).rejects.toThrow('Fehler');
    expect(state.preferredTemplateId()).toBe(2);
    expect(templateIds(state)).toEqual([2, 1, null]);
  });
});
