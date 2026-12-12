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

/** Joins the names of the set lookup values with " · ", skipping empty ones. */
export function joinNames(...items: ({ name: string } | null | undefined)[]): string {
  return items
    .filter((it): it is { name: string } => !!it)
    .map((it) => it.name)
    .join(' · ');
}
