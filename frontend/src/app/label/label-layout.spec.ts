import {
  cutLines,
  estimatedHeight,
  formatDecimal,
  gridError,
  gridSize,
  imageLayout,
  imageSize,
  labelPosition,
  labelsPerPage,
  paginate,
  parseDecimal,
} from './label-layout';
import { ImagePosition } from './label.service';
import { testFormats } from './label.test-data';

const [small, cut] = testFormats;

describe('gridSize', () => {
  it('computes the exact grid for all three starting formats', () => {
    expect(gridSize(small)).toEqual({ columns: 3, rows: 8 });
    expect(
      gridSize({
        labelWidth: 63.5,
        labelHeight: 38.1,
        marginTop: 15.15,
        marginLeft: 7.21,
        marginRight: 7.21,
        marginBottom: 15.15,
        gapX: 2.54,
        gapY: 0,
        cutMarks: false,
      }),
    ).toEqual({ columns: 3, rows: 7 });
    expect(gridSize(cut)).toEqual({ columns: 2, rows: 5 });
  });

  it('supports portrait labels', () => {
    expect(
      gridSize({
        labelWidth: 40,
        labelHeight: 80,
        marginTop: 10,
        marginLeft: 10,
        marginRight: 10,
        marginBottom: 10,
        gapX: 0,
        gapY: 0,
        cutMarks: true,
      }),
    ).toEqual({ columns: 4, rows: 3 });
  });

  it('handles exact fit, slightly too big, single label and rounding', () => {
    const base = {
      labelWidth: 100,
      labelHeight: 100,
      marginTop: 0,
      marginLeft: 0,
      marginRight: 0,
      marginBottom: 0,
      gapX: 0,
      gapY: 0,
      cutMarks: false,
    };
    expect(gridSize({ ...base, labelWidth: 105, labelHeight: 99 })).toEqual({
      columns: 2,
      rows: 3,
    });
    expect(gridSize({ ...base, labelWidth: 105.03 })).toEqual({ columns: 1, rows: 2 });
    expect(gridSize({ ...base, labelWidth: 210, labelHeight: 297 })).toEqual({
      columns: 1,
      rows: 1,
    });
    // Rounded margin within 0.02 mm tolerance keeps the column count.
    expect(gridSize({ ...base, labelWidth: 70, marginRight: 0.01 })).toEqual({
      columns: 3,
      rows: 2,
    });
  });
});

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
    // Adding gaps requires narrower labels so 3 columns still fit on 210 mm.
    expect(labelPosition({ ...small, labelWidth: 68, gapX: 2, gapY: 3 }, 4)).toEqual({
      left: 70,
      top: 40.5,
    });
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
    expect(cutLines({ ...cut, marginRight: 10, gapX: 5 }).x).toEqual([15, 105, 110, 200]);
  });
});

describe('gridError', () => {
  it('accepts grids that fit on A4', () => {
    expect(gridError(small)).toBe('');
    expect(gridError(cut)).toBe('');
    const decimals = {
      ...small,
      labelWidth: 63.5,
      labelHeight: 38.1,
      marginTop: 15.15,
      marginLeft: 7.21,
      marginRight: 7.21,
      marginBottom: 15.15,
      gapX: 2.54,
    };
    expect(gridError(decimals)).toBe('');
    expect(gridError({ ...small, labelWidth: 200.01, marginLeft: 5, marginRight: 5 })).toBe('');
  });

  it('explains what is wrong', () => {
    expect(gridError({ ...small, labelWidth: NaN })).toContain('als Zahl');
    expect(gridError({ ...small, labelWidth: 9.9 })).toContain('mindestens 10 x 10 mm');
    expect(gridError({ ...small, labelHeight: 0 })).toContain('mindestens 10 x 10 mm');
    expect(gridError({ ...small, marginRight: -1 })).toContain('nicht negativ');
    expect(gridError({ ...small, marginBottom: -1 })).toContain('nicht negativ');
    expect(gridError({ ...small, gapX: -1 })).toContain('nicht negativ');
    expect(gridError({ ...small, marginLeft: 100, marginRight: 50 })).toContain(
      '220 mm von 210 mm Breite',
    );
    expect(gridError({ ...small, marginTop: 200, marginBottom: 70 })).toContain(
      '307 mm von 297 mm Höhe',
    );
  });
});

describe('imageSize', () => {
  it('limits side images by inner height and half width', () => {
    expect(imageSize(50, { labelWidth: 70, labelHeight: 37 }, 2, 'left')).toBe(33);
    expect(imageSize(50, { labelWidth: 40, labelHeight: 80 }, 2, 'right')).toBe(18);
  });

  it('limits top images by inner width and half height', () => {
    expect(imageSize(50, { labelWidth: 40, labelHeight: 80 }, 2, 'top')).toBe(36);
    expect(imageSize(50, { labelWidth: 70, labelHeight: 37 }, 2, 'top')).toBe(16.5);
    expect(imageSize(20, { labelWidth: 40, labelHeight: 80 }, 2, 'top')).toBe(20);
    expect(imageSize(20, { labelWidth: 40, labelHeight: 40 }, 25, 'top')).toBe(0);
  });
});

describe('imageLayout', () => {
  const s = (position: ImagePosition, size: number, smallCount: number, smallSize = 8) => ({
    position,
    size,
    hideIfMissing: true,
    smallCount,
    smallSize,
  });

  it('matches the planned table values (padding 2 mm)', () => {
    const landscape = { labelWidth: 70, labelHeight: 37 };
    const portrait = { labelWidth: 40, labelHeight: 80 };

    const r1 = imageLayout(s(ImagePosition.ImageLeft, 25, 0), landscape, 2);
    expect(r1.cover).toBeCloseTo(25, 2);
    expect(r1.small).toBe(0);
    expect(r1.height).toBeCloseTo(25, 2);

    const r2 = imageLayout(s(ImagePosition.ImageLeft, 25, 3, 8), landscape, 2);
    expect(r2.cover).toBeCloseTo(24, 2);
    expect(r2.small).toBeCloseTo(7.33, 2);

    const r3 = imageLayout(s(ImagePosition.ImageLeft, 20, 1, 8), landscape, 2);
    expect(r3.cover).toBeCloseTo(20, 2);
    expect(r3.small).toBeCloseTo(8, 2);

    const r4 = imageLayout(s(ImagePosition.ImageLeft, 20, 5, 8), landscape, 2);
    expect(r4.cover).toBeCloseTo(20, 2);
    expect(r4.small).toBeCloseTo(3.2, 2);

    const r5 = imageLayout(s(ImagePosition.ImageTop, 30, 3, 8), portrait, 2);
    expect(r5.cover).toBeCloseTo(29, 2);
    expect(r5.small).toBeCloseTo(8, 2);

    const r6 = imageLayout(s(ImagePosition.ImageTop, 20, 3, 8), portrait, 2);
    expect(r6.cover).toBeCloseTo(20, 2);
    expect(r6.small).toBeCloseTo(8, 2);
  });

  it('returns zero for tiny labels and never overflows block height or row width', () => {
    expect(
      imageLayout(s(ImagePosition.ImageLeft, 20, 3, 8), { labelWidth: 4, labelHeight: 4 }, 2),
    ).toEqual({
      cover: 0,
      small: 0,
      height: 0,
    });
    expect(
      imageLayout(s(ImagePosition.ImageNone, 20, 3, 8), { labelWidth: 70, labelHeight: 37 }, 2),
    ).toEqual({
      cover: 0,
      small: 0,
      height: 0,
    });
    const tiny = imageLayout(
      s(ImagePosition.ImageLeft, 15, 5, 8),
      { labelWidth: 30, labelHeight: 15 },
      2,
    );
    expect(tiny.height).toBeLessThanOrEqual(11 + 1e-6);
    expect(5 * tiny.small + 4).toBeLessThanOrEqual(tiny.cover + 1e-6);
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
