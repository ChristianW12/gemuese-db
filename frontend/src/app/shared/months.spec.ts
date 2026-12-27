import { formatMonths, parseMonths, toggleMonth } from './months';

describe('months', () => {
  it('joins neighbouring months', () => {
    expect(formatMonths('2')).toBe('Februar');
    expect(formatMonths('2,3,4')).toBe('Februar–April');
    expect(formatMonths('3,4,9')).toBe('März–April, September');
  });

  it('joins months across the turn of the year', () => {
    expect(formatMonths('1,11,12')).toBe('November–Januar');
    expect(formatMonths('1,5,12')).toBe('Mai, Dezember–Januar');
  });

  it('handles all months and no month', () => {
    expect(formatMonths('1,2,3,4,5,6,7,8,9,10,11,12')).toBe('Ganzjährig');
    expect(formatMonths('')).toBe('');
  });

  it('reads only valid months', () => {
    expect(parseMonths('12, 2,2,0,13,x')).toEqual([2, 12]);
  });

  it('adds and removes months in calendar order', () => {
    expect(toggleMonth('', 11)).toBe('11');
    expect(toggleMonth('11', 2)).toBe('2,11');
    expect(toggleMonth('2,11', 2)).toBe('11');
    expect(toggleMonth('11', 11)).toBe('');
  });
});
