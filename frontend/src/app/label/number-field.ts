import { formatDecimal, parseDecimal } from './label-layout';

/**
 * Reads a number from an input's change event and keeps it between min and max.
 * Invalid text falls back to the previous value. The result is written back to
 * the input, because Angular does not update it when the value stays the same.
 */
export function readNumber(
  event: Event,
  limits: { min: number; max: number; previous: number; integer?: boolean },
): number {
  const input = event.target as HTMLInputElement;
  let n = parseDecimal(input.value);
  if (Number.isNaN(n)) n = limits.previous;
  if (limits.integer) n = Math.round(n);
  n = Math.min(Math.max(n, limits.min), limits.max);
  input.value = formatDecimal(n);
  return n;
}
