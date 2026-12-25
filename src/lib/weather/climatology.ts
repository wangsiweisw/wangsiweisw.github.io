// Pieces for "typical conditions" on a calendar day: the same week in past years, and percentiles. The race-day card
// (src/lib/forecast-card/race.ts) puts them together.

export interface Spread {
  p10: number;
  p50: number;
  p90: number;
}

/** rain during the race hours that counts as a wet day, mm */
export const RAIN_MM = 0.2;
const DAY = 86_400_000;

/** Linear-interpolated percentile (p in 0–1) of unsorted values. */
export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
export const spread = (values: number[]): Spread => ({ p10: percentile(values, 0.1), p50: percentile(values, 0.5), p90: percentile(values, 0.9) });

/** The ±`pad`-day window around month-day in a year, as YYYY-MM-DD. Feb 29 falls back to Feb 28 in other years. */
export function windowFor(year: number, monthDay: string, pad = 3): { start: string; end: string } {
  let [m, d] = monthDay.split('-').map(Number);
  if (m === 2 && d === 29 && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1) d = 28;
  const mid = Date.UTC(year, m - 1, d);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { start: iso(mid - pad * DAY), end: iso(mid + pad * DAY) };
}
