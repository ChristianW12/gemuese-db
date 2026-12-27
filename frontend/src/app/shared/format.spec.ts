import { formatAttributeValue, formatNumber } from './format';

describe('format', () => {
  it('formats numbers with German separators', () => {
    expect(formatNumber(1115)).toBe('1.115');
  });

  it('formats attribute values by field type', () => {
    expect(formatAttributeValue('text', '')).toBe('–');
    expect(formatAttributeValue('select', 'festkochend')).toBe('festkochend');
    expect(formatAttributeValue('boolean', '1')).toBe('Ja');
    expect(formatAttributeValue('boolean', '0')).toBe('Nein');
    expect(formatAttributeValue('number', '12.5')).toBe('12,5');
    expect(formatAttributeValue('number', '1500')).toBe('1.500');
    expect(formatAttributeValue('date', '2026-03-05')).toBe('5. März 2026');
    expect(formatAttributeValue('months', '1,11,12')).toBe('November–Januar');
  });
});
