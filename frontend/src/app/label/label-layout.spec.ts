import {
  cutLines,
  estimatedHeight,
  formatDecimal,
  gridError,
  labelPosition,
  labelsPerPage,
  paginate,
  parseDecimal,
} from './label-layout';
import { testFormats } from './label.test-data';

const [small, cut] = testFormats;

describe('paginate', () => {
  const pageCount = (count: number, start: number) =>
    paginate(new Array(count).fill('x'), labelsPerPage(small), start).length;

  it('breaks after a full sheet', () => {
    expect(pageCount(1, 1)).toBe(1);
    expect(pageCount(24, 1)).toBe(1);
    expect(pageCount(25, 1)).toBe(2);
    expect(pageCount(24, 2)).toBe(2);
  });

  it('leaves the positions before the start empty', () => {
    expect(paginate(['a', 'b', 'c'], 4, 3)).toEqual([[null, null, 'a', 'b'], ['c']]);
  });

  it('limits an invalid start to the sheet', () => {
    expect(paginate(['a'], 2, 9)).toEqual([[null, 'a']]);
    expect(paginate(['a'], 2, 0)).toEqual([['a']]);
    expect(paginate(['a'], 2, NaN)).toEqual([['a']]);
  });

  it('has no page without labels', () => {
    expect(paginate([], 24, 5)).toEqual([]);
  });
});

describe('labelPosition', () => {
  it('counts row by row and includes margins and gaps', () => {
    expect(labelPosition(small, 0)).toEqual({ left: 0, top: 0.5 });
    expect(labelPosition(small, 4)).toEqual({ left: 70, top: 37.5 });
    expect(labelPosition({ ...small, gapX: 2, gapY: 3 }, 4)).toEqual({ left: 72, top: 40.5 });
  });
});

describe('cutLines', () => {
  it('shares the edge of neighbouring labels', () => {
    expect(cutLines(cut)).toEqual({
      x: [15, 105, 195],
      y: [23.5, 73.5, 123.5, 173.5, 223.5, 273.5],
    });
  });

  it('has two edges per gap', () => {
    expect(cutLines({ ...cut, gapX: 5 }).x).toEqual([15, 105, 110, 200]);
  });
});

describe('gridError', () => {
  it('accepts grids that fit on A4', () => {
    expect(gridError(small)).toBe('');
    expect(gridError(cut)).toBe('');
    // 3 x 7 with 63.5 mm labels: decimals must not fail by rounding.
    const decimals = {
      ...small,
      labelWidth: 63.5,
      labelHeight: 38.1,
      rows: 7,
      marginTop: 15.15,
      marginLeft: 7.21,
      gapX: 2.54,
    };
    expect(gridError(decimals)).toBe('');
  });

  it('explains what is wrong', () => {
    expect(gridError({ ...small, labelWidth: NaN })).toContain('als Zahl');
    expect(gridError({ ...small, labelWidth: 0 })).toContain('größer als 0');
    expect(gridError({ ...small, columns: 2.5 })).toContain('ganze Zahlen');
    expect(gridError({ ...small, rows: 51 })).toContain('zwischen 1 und 50');
    expect(gridError({ ...small, gapX: -1 })).toContain('nicht negativ');
    expect(gridError({ ...small, marginLeft: 0.5 })).toContain('210,5 mm breit');
    expect(gridError({ ...small, marginTop: 2 })).toContain('298 mm hoch');
  });
});

describe('estimatedHeight', () => {
  it('adds up all lines in mm', () => {
    // 72 pt are 25.4 mm, times the line height 1.2.
    expect(estimatedHeight([{ fontSize: 72, maxLines: 1 }])).toBeCloseTo(30.48);
    expect(
      estimatedHeight([
        { fontSize: 36, maxLines: 2 },
        { fontSize: 72, maxLines: 1 },
      ]),
    ).toBeCloseTo(60.96);
  });
});

describe('decimals', () => {
  it('reads comma and point', () => {
    expect(parseDecimal('63,5')).toBe(63.5);
    expect(parseDecimal(' 63.5 ')).toBe(63.5);
    expect(parseDecimal('-1')).toBe(-1);
    for (const text of ['', 'abc', '1,2,3', '1e3', '5 mm']) expect(parseDecimal(text)).toBeNaN();
  });

  it('formats with a comma', () => {
    expect(formatDecimal(63.5)).toBe('63,5');
    expect(formatDecimal(70)).toBe('70');
    expect(formatDecimal(NaN)).toBe('');
  });
});
