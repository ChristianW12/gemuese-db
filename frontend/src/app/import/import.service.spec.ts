import { templateFilename } from './import.service';

describe('templateFilename', () => {
  it('names the type and leaves out characters that files must not contain', () => {
    expect(templateFilename('xlsx', null)).toBe('import-vorlage.xlsx');
    expect(templateFilename('csv', { id: 1, name: 'Süße Paprika / Chili' })).toBe(
      'import-vorlage-süße-paprika-chili.csv',
    );
  });
});
