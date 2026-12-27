/** German month names; the index is the month number minus 1. */
export const MONTH_NAMES: readonly string[] = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

/** Reads a stored value such as "2,3,4" as sorted month numbers (1 to 12). */
export function parseMonths(value: string): number[] {
  const months = value
    .split(',')
    .map(Number)
    .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);
  return [...new Set(months)].sort((a, b) => a - b);
}

/** Adds or removes a month and returns the new stored value. */
export function toggleMonth(value: string, month: number): string {
  const months = parseMonths(value);
  const next = months.includes(month) ? months.filter((m) => m !== month) : [...months, month];
  return next.sort((a, b) => a - b).join(',');
}

/**
 * Months as text. Neighbouring months are joined, also across the turn of the
 * year: "2,3,4" is "Februar–April", "1,11,12" is "November–Januar" and "3,4,9"
 * is "März–April, September".
 */
export function formatMonths(value: string): string {
  const months = new Set(parseMonths(value));
  if (months.size === 12) return 'Ganzjährig';

  const next = (m: number) => (m % 12) + 1;
  const previous = (m: number) => ((m + 10) % 12) + 1;
  return [...months]
    .filter((m) => !months.has(previous(m))) // first month of every range
    .map((start) => {
      let end = start;
      while (months.has(next(end))) end = next(end);
      const name = MONTH_NAMES[start - 1];
      return end === start ? name : `${name}–${MONTH_NAMES[end - 1]}`;
    })
    .join(', ');
}
