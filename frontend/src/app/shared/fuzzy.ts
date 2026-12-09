/**
 * Small fuzzy search without external dependencies.
 *
 * Matches are ranked from best to worst:
 *   exact > prefix > word prefix > substring > characters in order > one or two typos
 * Case and accents are ignored, so "apfel" also finds "Äpfel".
 */

/** Lower case, accents removed (ä -> a, é -> e), ß -> ss, surrounding spaces trimmed. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove the combining accent marks left by NFD
    .replace(/ß/g, 'ss')
    .trim();
}

/**
 * Returns a score for how well query matches text, or null for no match.
 * Higher is better. An empty query matches everything.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = normalize(query);
  const t = normalize(text);

  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 900 - (t.length - q.length);

  // A later word starts with the query, e.g. "herz" in "ochsen herz".
  if (t.split(/[\s\-_/]+/).some((word) => word.startsWith(q))) return 800;

  const index = t.indexOf(q);
  if (index >= 0) return 700 - index;

  // All characters appear in order, e.g. "tmt" in "tomate". Fewer gaps rank higher.
  const gaps = subsequenceGaps(q, t);
  if (gaps !== null) return 500 - gaps;

  // Tolerate typos: compare with the start of the text of the same length and the whole text.
  const allowed = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (allowed > 0) {
    const distance = Math.min(
      damerauLevenshtein(q, t.slice(0, q.length)),
      damerauLevenshtein(q, t),
    );
    if (distance <= allowed) return 300 - distance * 50;
  }

  return null;
}

/**
 * Filters and sorts items by how well their text matches the query.
 * Items with equal scores keep alphabetical order.
 */
export function fuzzyFilter<T>(items: readonly T[], query: string, text: (item: T) => string): T[] {
  const scored: { item: T; score: number; label: string }[] = [];
  for (const item of items) {
    const label = text(item);
    const score = fuzzyScore(query, label);
    if (score !== null) scored.push({ item, score, label });
  }
  scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, 'de'));
  return scored.map((s) => s.item);
}

/** Number of skipped characters if all of q appears in t in order, otherwise null. */
function subsequenceGaps(q: string, t: string): number | null {
  let gaps = 0;
  let ti = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    gaps += found - ti;
    ti = found + 1;
  }
  return gaps;
}

/**
 * Edit distance where inserting, deleting, replacing or swapping two neighbouring
 * characters each counts as one step ("tmoate" -> "tomate" is 1).
 */
export function damerauLevenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));

  for (let i = 0; i < rows; i++) d[i][0] = i;
  for (let j = 0; j < cols; j++) d[0][j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1, // deletion
        d[i][j - 1] + 1, // insertion
        d[i - 1][j - 1] + cost, // replacement
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swap of neighbours
      }
    }
  }
  return d[a.length][b.length];
}
