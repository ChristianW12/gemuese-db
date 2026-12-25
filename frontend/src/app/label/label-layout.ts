import type { LabelField, SheetFormatInput } from './label.service';

/** A4 portrait in millimeters. */
export const PAGE_WIDTH = 210;
export const PAGE_HEIGHT = 297;

/** Line height of the label text, relative to the font size. */
export const LINE_HEIGHT = 1.2;

/** Absorbs rounding errors when adding decimal measures; same value as in the backend. */
const TOLERANCE = 0.01;
const MAX_GRID = 50;
const MM_PER_PT = 25.4 / 72;

/** The measures of a sheet format, without its name. */
export type SheetGrid = Omit<SheetFormatInput, 'name'>;

export function labelsPerPage(grid: SheetGrid): number {
  return grid.columns * grid.rows;
}

/** Position of a label on the sheet in mm. index counts row by row from 0. */
export function labelPosition(grid: SheetGrid, index: number): { left: number; top: number } {
  const column = index % grid.columns;
  const row = Math.floor(index / grid.columns);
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
  const edges = (count: number, margin: number, size: number, gap: number) => {
    const values = Array.from({ length: count }, (_, i) => margin + i * (size + gap));
    // Neighbouring labels without a gap share an edge; rounding makes them equal.
    const all = values.flatMap((v) => [v, v + size]).map((v) => Math.round(v * 100) / 100);
    return [...new Set(all)];
  };
  return {
    x: edges(grid.columns, grid.marginLeft, grid.labelWidth, grid.gapX),
    y: edges(grid.rows, grid.marginTop, grid.labelHeight, grid.gapY),
  };
}

/**
 * Checks a grid with the same rules as the backend, for instant feedback while
 * typing. Returns a German message or an empty string if the grid is valid.
 */
export function gridError(grid: SheetGrid): string {
  const { labelWidth, labelHeight, columns, rows, marginTop, marginLeft, gapX, gapY } = grid;
  const all = [labelWidth, labelHeight, columns, rows, marginTop, marginLeft, gapX, gapY];
  if (!all.every(Number.isFinite)) return 'Bitte alle Maße als Zahl eingeben.';
  if (labelWidth <= 0 || labelHeight <= 0) {
    return 'Breite und Höhe des Etiketts müssen größer als 0 sein.';
  }
  const validCount = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_GRID;
  if (!validCount(columns) || !validCount(rows)) {
    return `Spalten und Zeilen müssen ganze Zahlen zwischen 1 und ${MAX_GRID} sein.`;
  }
  if (Math.min(marginTop, marginLeft, gapX, gapY) < 0) {
    return 'Ränder und Abstände dürfen nicht negativ sein.';
  }
  const width = marginLeft + columns * labelWidth + (columns - 1) * gapX;
  if (width > PAGE_WIDTH + TOLERANCE) {
    return `Die Etiketten sind zusammen ${formatDecimal(width)} mm breit, ein A4-Blatt hat nur ${PAGE_WIDTH} mm.`;
  }
  const height = marginTop + rows * labelHeight + (rows - 1) * gapY;
  if (height > PAGE_HEIGHT + TOLERANCE) {
    return `Die Etiketten sind zusammen ${formatDecimal(height)} mm hoch, ein A4-Blatt hat nur ${PAGE_HEIGHT} mm.`;
  }
  return '';
}

/** Height in mm the fields need if every one uses all of its lines. */
export function estimatedHeight(fields: readonly Pick<LabelField, 'fontSize' | 'maxLines'>[]) {
  return fields.reduce((sum, f) => sum + f.fontSize * MM_PER_PT * LINE_HEIGHT * f.maxLines, 0);
}

/**
 * Edge length in mm the image really gets. It never exceeds the height inside
 * the margins or half of the width, so there is always room for the text.
 */
export function imageSize(
  size: number,
  label: Pick<SheetGrid, 'labelWidth' | 'labelHeight'>,
  padding: number,
): number {
  const width = label.labelWidth - 2 * padding;
  const height = label.labelHeight - 2 * padding;
  return Math.max(0, Math.min(size, height, width / 2));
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
