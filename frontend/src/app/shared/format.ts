import { formatMonths } from './months';

/** Formats an ISO 8601 timestamp as a German date, e.g. "9. Dezember 2026". */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Formats a number with German thousands separators, e.g. "1.115". */
export function formatNumber(n: number): string {
  return n.toLocaleString('de-DE');
}

/**
 * Formats a stored attribute value for display according to its field type
 * ("text", "number", "date", "months", "boolean" or "select"). Empty values become "–".
 */
export function formatAttributeValue(fieldType: string, value: string): string {
  if (value === '') return '–';
  switch (fieldType) {
    case 'boolean':
      return value === '1' ? 'Ja' : 'Nein';
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? n.toLocaleString('de-DE', { maximumFractionDigits: 10 }) : value;
    }
    case 'date': {
      // Built from the parts, so the date does not shift with the time zone.
      const [y, m, d] = value.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      if (Number.isNaN(date.getTime())) return value;
      return date.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
    }
    case 'months':
      return formatMonths(value);
    default:
      return value;
  }
}
