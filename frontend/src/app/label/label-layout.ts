import type { ImageSettings, LabelField, SheetFormatInput } from './label.service';

/** A4 portrait in millimeters. */
export const PAGE_WIDTH = 210;
export const PAGE_HEIGHT = 297;

/** Line height of the label text, relative to the font size. */
export const LINE_HEIGHT = 1.2;

/** Absorbs rounding errors (margins from migration 009 are rounded to 0.01 mm); same value as in the backend. */
const TOLERANCE = 0.02;
const MIN_LABEL_SIZE = 10;
const MM_PER_PT = 25.4 / 72;

/** The measures of a sheet format, without its name. */
export type SheetGrid = Omit<SheetFormatInput, 'name'>;

/** Calculates how many labels fit on an A4 sheet horizontally and vertically. */
export function gridSize(grid: SheetGrid): { columns: number; rows: number } {
  const fit = (page: number, start: number, end: number, size: number, gap: number) => {
    const step = size + gap;
    if (![start, end, size, gap].every(Number.isFinite) || size <= 0 || gap < 0 || step <= 0) {
      return 0;
    }
    return Math.max(0, Math.floor((page - start - end + gap + TOLERANCE) / step));
  };
  return {
    columns: fit(PAGE_WIDTH, grid.marginLeft, grid.marginRight, grid.labelWidth, grid.gapX),
    rows: fit(PAGE_HEIGHT, grid.marginTop, grid.marginBottom, grid.labelHeight, grid.gapY),
  };
}

export function labelsPerPage(grid: SheetGrid): number {
  const { columns, rows } = gridSize(grid);
  return columns * rows;
}

/** Position of a label on the sheet in mm. index counts row by row from 0. */
export function labelPosition(grid: SheetGrid, index: number): { left: number; top: number } {
  const { columns } = gridSize(grid);
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    left: grid.marginLeft + column * (grid.labelWidth + grid.gapX),
    top: grid.marginTop + row * (grid.labelHeight + grid.gapY),
  };
}

/**
 * Distributes labels over sheets. start is the position of the first label
 * (from 1), so a partly used sheet can be continued. Skipped positions are null.
 */
export function paginate<T>(labels: readonly T[], perPage: number, start = 1): (T | null)[][] {
  if (!labels.length || perPage < 1) return [];
  const skipped = Math.min(Math.max(Math.trunc(start) || 1, 1), perPage) - 1;
  const slots: (T | null)[] = [...new Array<null>(skipped).fill(null), ...labels];
  const pages: (T | null)[][] = [];
  for (let i = 0; i < slots.length; i += perPage) pages.push(slots.slice(i, i + perPage));
  return pages;
}

/** Edges of all labels in mm, without duplicates: where to cut plain paper. */
export function cutLines(grid: SheetGrid): { x: number[]; y: number[] } {
  const { columns, rows } = gridSize(grid);
  const edges = (count: number, margin: number, size: number, gap: number) => {
    const values = Array.from({ length: count }, (_, i) => margin + i * (size + gap));
    // Neighbouring labels without a gap share an edge; rounding makes them equal.
    const all = values.flatMap((v) => [v, v + size]).map((v) => Math.round(v * 100) / 100);
    return [...new Set(all)];
  };
  return {
    x: edges(columns, grid.marginLeft, grid.labelWidth, grid.gapX),
    y: edges(rows, grid.marginTop, grid.labelHeight, grid.gapY),
  };
}

/**
 * Checks a grid with the same rules as the backend, for instant feedback while
 * typing. Returns a German message or an empty string if the grid is valid.
 */
export function gridError(grid: SheetGrid): string {
  const { labelWidth, labelHeight, marginTop, marginLeft, marginRight, marginBottom, gapX, gapY } =
    grid;
  const all = [
    labelWidth,
    labelHeight,
    marginTop,
    marginLeft,
    marginRight,
    marginBottom,
    gapX,
    gapY,
  ];
  if (!all.every(Number.isFinite)) return 'Bitte alle Maße als Zahl eingeben.';
  if (labelWidth < MIN_LABEL_SIZE || labelHeight < MIN_LABEL_SIZE) {
    return `Das Etikett muss mindestens ${MIN_LABEL_SIZE} x ${MIN_LABEL_SIZE} mm groß sein.`;
  }
  if (Math.min(marginTop, marginLeft, marginRight, marginBottom, gapX, gapY) < 0) {
    return 'Ränder und Abstände dürfen nicht negativ sein.';
  }
  const width = marginLeft + labelWidth + marginRight;
  if (width > PAGE_WIDTH + TOLERANCE) {
    return `Das Etikett passt mit den Rändern nicht auf ein A4-Blatt (${formatDecimal(width)} mm von ${PAGE_WIDTH} mm Breite).`;
  }
  const height = marginTop + labelHeight + marginBottom;
  if (height > PAGE_HEIGHT + TOLERANCE) {
    return `Das Etikett passt mit den Rändern nicht auf ein A4-Blatt (${formatDecimal(height)} mm von ${PAGE_HEIGHT} mm Höhe).`;
  }
  return '';
}

/** Height in mm the fields need if every one uses all of its lines. */
export function estimatedHeight(fields: readonly Pick<LabelField, 'fontSize' | 'maxLines'>[]) {
  return fields.reduce((sum, f) => sum + f.fontSize * MM_PER_PT * LINE_HEIGHT * f.maxLines, 0);
}

/** Gap between the cover image and the text in mm. */
export const IMAGE_GAP_MM = 2;
/** Gap between the cover image and the small image row (and between small images) in mm. */
export const SMALL_GAP_MM = 1;

/** Computed edge lengths and total block height for the cover and small image row (in mm). */
export interface ImageLayout {
  cover: number;
  small: number;
  height: number;
}

/**
 * Edge length in mm the image really gets. Next to the text it never exceeds
 * the inner height or half the inner width; above the text it never exceeds
 * the inner width or half the inner height, so there is always room for text.
 */
export function imageSize(
  size: number,
  label: Pick<SheetGrid, 'labelWidth' | 'labelHeight'>,
  padding: number,
  position: string = 'left',
): number {
  const width = label.labelWidth - 2 * padding;
  const height = label.labelHeight - 2 * padding;
  const limit = position === 'top' ? Math.min(width, height / 2) : Math.min(height, width / 2);
  return Math.max(0, Math.min(size, limit));
}

/**
 * Computes cover and small-image sizes in mm. Always uses the template's
 * configured smallCount so cover and small images stay uniform across labels.
 */
export function imageLayout(
  settings: ImageSettings,
  label: Pick<SheetGrid, 'labelWidth' | 'labelHeight'>,
  padding: number,
): ImageLayout {
  if (settings.position === 'none') return { cover: 0, small: 0, height: 0 };
  const n = Math.max(0, Math.trunc(settings.smallCount || 0));
  if (n === 0) {
    const cover = imageSize(settings.size, label, padding, settings.position);
    return { cover, small: 0, height: cover };
  }

  const w = label.labelWidth - 2 * padding;
  const h = label.labelHeight - 2 * padding;
  if (w <= 0 || h <= 0) return { cover: 0, small: 0, height: 0 };

  const isTop = settings.position === 'top';
  const block = isTop ? h / 2 : h;
  const s0 = Math.min(settings.smallSize, block / 3);
  const widthLimit = isTop ? w : w / 2;
  const cover = Math.max(0, Math.min(settings.size, widthLimit, block - s0 - SMALL_GAP_MM));
  if (cover === 0) return { cover: 0, small: 0, height: 0 };

  const row = isTop ? w : cover;
  const small = Math.max(0, Math.min(s0, (row - (n - 1) * SMALL_GAP_MM) / n));
  const height = small > 0 ? cover + SMALL_GAP_MM + small : cover;
  return { cover, small, height };
}

/** Reads a number typed with a decimal comma or point; NaN if it is not a number. */
export function parseDecimal(text: string): number {
  const t = text.trim().replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}

/** Formats a measure for display and input fields, e.g. "63,5". */
export function formatDecimal(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : '';
}
