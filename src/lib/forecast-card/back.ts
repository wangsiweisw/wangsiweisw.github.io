// "Look back" numbers: for dates that have passed, what each model had forecast 1 to 7 days before, and what happened.
// Forecasts come from Open-Meteo's archive of past runs; what happened from ERA5, or, for the last week or so that ERA5
// hasn't reached, from ECMWF's own high-resolution analysis.
import { getJSON } from '../open-meteo';
import { clockFor } from './clock';
import { ARCHIVE, MAX_RANGE, PREV, type Place } from './fetch';
import { snowAt } from './snowline';
import { addDays, daysBetween, memberSeries, type Hourly, type MemberDay } from './stats';

/** Days ahead looked at, furthest first. */
export const BACK_LEADS = [7, 5, 3, 2, 1];
/** The archive of past forecasts starts here (AIFS a year later). */
export const BACK_START = '2024-02-01';
const MODELS = [
  { key: 'aifs', id: 'ecmwf_aifs025_single', name: 'AIFS' },
  { key: 'ifs', id: 'ecmwf_ifs025', name: 'IFS' },
  { key: 'gfs', id: 'gfs_seamless', name: 'GFS' },
] as const;
export type BackModel = (typeof MODELS)[number]['key'];

export interface BackData {
  place: Place;
  today: string;
  from: string;
  to: string;
  days: string[];
  /** ERA5 hasn't got to these days yet, so this is ECMWF's analysis */
  provisional: boolean;
  actual: MemberDay[];
  /** each day as forecast `lead` days before it; null where the archive has nothing */
  models: { key: BackModel; name: string; byLead: Record<number, (MemberDay | null)[]> }[];
}

const VARS = ['temperature_2m', 'dew_point_2m', 'precipitation'];

/** One day after another from hourly values, rain and snow told apart by the wet-bulb rule at the place's height. */
function daily(j: any, days: string[], suffix = ''): (MemberDay | null)[] {
  const h = { time: j.hourly.time, ...Object.fromEntries(VARS.map((v) => [v, j.hourly[v + suffix] ?? []])) } as Hourly;
  const series = memberSeries(h, snowAt(Number.isFinite(j.elevation) ? j.elevation : 0));
  return days.map((d) => series.get(d)?.[0] ?? null);
}

/** What a stretch of days adds up to; null if a day is missing. */
export function total(days: (MemberDay | null)[], what: 'p' | 'sn'): number | null {
  return days.length && days.every(Boolean) ? days.reduce((a, d) => a + d![what], 0) : null;
}

/** How far a forecast's daily highs and lows were from the real ones, °C, on average. */
export function missBy(forecast: (MemberDay | null)[], actual: MemberDay[]): number | null {
  const off = forecast.flatMap((f, i) => (f ? [Math.abs(f.tx - actual[i].tx), Math.abs(f.tn - actual[i].tn)] : []));
  return off.length >= actual.length ? off.reduce((a, b) => a + b, 0) / off.length : null;
}

export async function loadBack(place: Place, from: string, to: string, onUpdate: (d: BackData) => void, now = Date.now()): Promise<BackData> {
  const q = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto`;
  const truth = (model: string) => getJSON(`${ARCHIVE}?${q}&models=${model}&hourly=${VARS.join(',')}&start_date=${from}&end_date=${to}`);
  const past = VARS.flatMap((v) => BACK_LEADS.map((n) => `${v}_previous_day${n}`)).join(',');
  const [era5, ...runs] = await Promise.all([
    truth('era5'),
    ...MODELS.map((m) => getJSON(`${PREV}?${q}&models=${m.id}&hourly=${past}&start_date=${from}&end_date=${to}`)),
  ]);

  // only days that are over where the place is
  const zone = [era5, ...runs].find((j) => j?.timezone);
  if (!zone) throw new Error('archive');
  const today = clockFor(zone.timezone, zone.utc_offset_seconds).local(now).slice(0, 10);
  const last = addDays(today, -1);
  if (to > last) return loadBack(place, from > last ? last : from, last, onUpdate, now);
  if (daysBetween(from, to) + 1 > MAX_RANGE) from = addDays(to, 1 - MAX_RANGE);
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));

  let actual = era5?.hourly ? daily(era5, days) : [];
  const provisional = !actual.length || actual.some((d) => !d);
  if (provisional) {
    const ifs = await truth('ecmwf_ifs');
    actual = ifs?.hourly ? daily(ifs, days) : [];
  }
  // yesterday's last hours can still be missing: stop at the last full day
  const full = actual.includes(null) ? actual.indexOf(null) : actual.length;
  if (!full) throw new Error('truth');
  days.length = actual.length = full;

  const models = MODELS.flatMap((m, i) => {
    if (!runs[i]?.hourly) return [];
    const byLead = Object.fromEntries(BACK_LEADS.map((n) => [n, daily(runs[i], days, `_previous_day${n}`)]));
    return Object.values(byLead).some((d) => d.some(Boolean)) ? [{ key: m.key, name: m.name, byLead }] : [];
  });
  if (!models.length) throw new Error('forecasts');
  const data: BackData = { place, today, from, to: days.at(-1)!, days, provisional, actual: actual as MemberDay[], models };
  onUpdate(data);
  return data;
}
