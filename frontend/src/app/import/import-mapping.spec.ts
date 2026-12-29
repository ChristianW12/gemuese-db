import { buildMapping, suggestChoices } from './import-mapping';

const column = (index: number, header: string, detected = 'text') => ({
  index,
  header,
  detected,
  samples: [],
});

describe('import mapping', () => {
  it('suggests attributes and recognizes availability once', () => {
    const choices = suggestChoices([
      column(4, 'Ertrag', 'number'),
      column(6, 'Verfügbar', 'boolean'),
      column(7, 'available', 'boolean'),
      column(8, 'Leer', 'empty'),
    ]);
    expect(choices.map((c) => c.role)).toEqual([
      'attribute',
      'available',
      'attribute',
      'attribute',
    ]);
    expect(choices[3].fieldType).toBe('text');
  });

  it('uses the column index of the file, not the position in the list', () => {
    const mapping = buildMapping([
      { column: 4, role: 'attribute', fieldType: 'number' },
      { column: 5, role: 'ignore', fieldType: 'text' },
      { column: 6, role: 'available', fieldType: 'boolean' },
    ]);
    expect(mapping).toEqual({
      availableColumn: 6,
      attributes: [{ column: 4, fieldType: 'number' }],
    });
  });
});
