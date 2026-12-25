// Race-day card numbers: the weather between the gun and the finish, from the ensembles when the day is within reach
// and always from the same week of the past 20 years, and what temperature and dew point do to pace (Mark Hadley's
// table, src/lib/running/heatAdjustment.ts).
import { sunElevation } from '../../scripts/astro';
import { getJSON } from '../open-meteo';
import { heatScore } from '../running/heatAdjustment';
import { RAIN_MM, spread, windowFor, type Spread } from '../weather/climatology';
import { cToF, parseDuration } from '../weather/units';
import { clockFor, hourIndex, type Clock } from './clock';
import { ARCHIVE, ENSEMBLES, ensemble, localToday, type Lang, type Place, type Status } from './fetch';
import { addDays, daysBetween, type Hourly } from './stats';

const HOUR = 3600_000;
/** Race distances, km. */
export const DISTANCES = { '5k': 5, '10k': 10, half: 21.0975, full: 42.195 } as const;
export type Distance = keyof typeof DISTANCES;
/** How long to look at when there's no goal: about the middle of the field, s. */
export const USUAL: Record<Distance, number> = { '5k': 30 * 60, '10k': 62 * 60, half: 130 * 60, full: 270 * 60 };
/** The ensembles' reach, in days from today. */
export const RACE_REACH = 14;
/** Furthest race date offered, in days: past the ensembles it's the past years' weather alone. */
export const RACE_HORIZON = 365;
export const YEARS = 20;

export interface Race {
  /** local start time, "08:00" */
  start: string;
  dist: Distance;
  /** goal time, s */
  goal: number | null;
}

/**
 * A goal time as people type it: "1:36:24", "13624" on a phone's number pad, a Chinese keyboard's "1：36：24", "22:08" for
 * a 5K, and "1:45" for a half as an hour and three quarters. Null unless it's a pace someone could run the distance at
 * (between 2:15 and 16:00 a kilometre).
 */
export function parseGoal(text: string, dist: Distance): number | null {
  let s = text.trim().replace(/[：.\s]+/g, ':');
  if (/^\d{3,6}$/.test(s)) s = s.replace(/\B(?=(\d\d)+$)/g, ':');
  const long = DISTANCES[dist] > 15;
  const t = parseDuration(long && /^\d{1,2}:\d{2}$/.test(s) ? `${s}:00` : s);
  const pace = t && t / DISTANCES[dist];
  return pace && pace >= 135 && pace <= 960 ? t : null;
}

/** One way the race could go, or once went: a member of an ensemble or a past day. */
export interface Run {
  /** °C at the start, at the finish and on average */
  t0: number;
  t1: number;
  t: number;
  /** average dew point, °C, and wind, km/h */
  td: number;
  wind: number;
  /** mm during the race */
  rain: number;
}

export interface Side {
  n: number;
  t0: Spread;
  t1: Spread;
  t: Spread;
  td: Spread;
  wind: Spread;
  /** temperature plus dew point, °F, as Hadley's table wants it */
  score: Spread;
  /** share with rain during the race, % */
  rain: number;
}

/** An hour before the start to an hour after the finish: °C, km/h, and the share with rain (%). */
export type HourOf = { temp: number; wind: number; rain: number };

export interface RaceData {
  place: Place;
  race: Race;
  date: string;
  today: string;
  /** the race, start to finish, UTC ms, and its hours with one either side */
  from: number;
  to: number;
  hours: number[];
  tz?: string;
  offset: number;
  /** the start is before first light */
  darkStart: boolean;
  models: { key: string; name: string; org: Record<Lang, string>; side: Side; hourly: (HourOf | null)[] }[];
  missing: string[];
  /** the same week in past years */
  past: (Side & { hourly: { temp: Spread; rain: number }[]; years: { year: number; lo: number; mid: number; hi: number; score: number }[] }) | null;
  pastStatus: Status;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

type Answer = { hourly: Hourly; utc_offset_seconds?: number; timezone?: string };
type Columns = Record<'temperature_2m' | 'dew_point_2m' | 'wind_speed_10m' | 'precipitation', (number | null)[]>;

/** Each member's columns, by its name in the answer. */
function membersOf(h: Hourly): Columns[] {
  return Object.keys(h)
    .filter((k) => k === 'temperature_2m' || k.startsWith('temperature_2m_member'))
    .map((k) => {
      const s = k.slice('temperature_2m'.length);
      const col = (v: string) => (h[v + s] ?? []) as (number | null)[];
      return { temperature_2m: col('temperature_2m'), dew_point_2m: col('dew_point_2m'), wind_speed_10m: col('wind_speed_10m'), precipitation: col('precipitation') };
    });
}

/** The value at any moment, on a straight line between the hours around it. */
function valueAt(col: (number | null)[], at: Map<number, number>, ms: number, base: number): number {
  const h = base + Math.floor((ms - base) / HOUR) * HOUR;
  const a = col[at.get(h) ?? -1];
  if (ms === h) return num(a) ? a : NaN;
  const b = col[at.get(h + HOUR) ?? -1];
  return num(a) && num(b) ? a + ((b - a) * (ms - h)) / HOUR : NaN;
}

/** The weather of one race: averages over it every quarter of an hour, and the rain that falls in it. */
export function runOf(c: Columns, at: Map<number, number>, from: number, to: number): Run | null {
  const base = [...at.keys()][0];
  const steps = Math.max(1, Math.round((to - from) / (HOUR / 4)));
  const over = (col: (number | null)[]) => Array.from({ length: steps + 1 }, (_, i) => valueAt(col, at, from + ((to - from) * i) / steps, base));
  const [t, td, wind] = [over(c.temperature_2m), over(c.dew_point_2m), over(c.wind_speed_10m)];
  if (![...t, ...td].every(num)) return null;
  // precipitation comes as the total of the hour before each time
  let rain = 0;
  for (let h = base + Math.floor((from - base) / HOUR) * HOUR + HOUR; h - HOUR < to; h += HOUR) {
    const p = c.precipitation[at.get(h) ?? -1];
    if (num(p)) rain += (p * (Math.min(h, to) - Math.max(h - HOUR, from))) / HOUR;
  }
  return { t0: t[0], t1: t.at(-1)!, t: mean(t), td: mean(td), wind: wind.every(num) ? mean(wind) : NaN, rain };
}

export function side(runs: Run[]): Side {
  const s = (f: (r: Run) => number) => spread(runs.map(f).filter(num));
  return {
    n: runs.length,
    t0: s((r) => r.t0),
    t1: s((r) => r.t1),
    t: s((r) => r.t),
    td: s((r) => r.td),
    wind: s((r) => r.wind),
    score: s((r) => heatScore(cToF(r.t), cToF(r.td))),
    rain: Math.round((100 * runs.filter((r) => r.rain >= RAIN_MM).length) / Math.max(1, runs.length)),
  };
}

/** The moments a race covers on some date, by the clock on the wall there. */
export function raceTimes(clock: Clock, date: string, race: Race): { from: number; to: number; hours: number[] } {
  const from = clock.utc(`${date}T${race.start}`);
  const to = from + (race.goal ?? USUAL[race.dist]) * 1000;
  // whole hours on that clock, one either side
  const first = clock.utc(`${date}T${race.start.slice(0, 2)}:00`) - HOUR;
  const hours: number[] = [];
  for (let h = first; h < to + HOUR; h += HOUR) hours.push(h);
  return { from, to, hours };
}

/** Archive answers stay in memory, so a new start time or goal doesn't ask again. */
const asked = new Map<string, Promise<any>>();
function archive(url: string): Promise<any> {
  if (!asked.has(url)) {
    const v = getJSON(url);
    asked.set(url, v);
    v.then((j) => j || asked.delete(url));
  }
  return asked.get(url)!;
}

const VARS = 'temperature_2m,dew_point_2m,wind_speed_10m,precipitation';

/** One past year: its seven races, and the hours around them. */
interface Year {
  year: number;
  runs: Run[];
  hourly: { t: number[]; wet: number }[];
}

/** The past years so far, put together. */
function together(years: Year[]): NonNullable<RaceData['past']> {
  const sorted = years.filter((y) => y.runs.length).sort((a, b) => a.year - b.year);
  return {
    ...side(sorted.flatMap((y) => y.runs)),
    hourly: sorted[0].hourly.map((_, i) => {
      const t = sorted.flatMap((y) => y.hourly[i].t);
      return { temp: spread(t), rain: Math.round((100 * sorted.reduce((a, y) => a + y.hourly[i].wet, 0)) / Math.max(1, t.length)) };
    }),
    years: sorted.map((y) => {
      const t = spread(y.runs.map((r) => r.t));
      return { year: y.year, lo: Math.min(...y.runs.map((r) => r.t)), mid: t.p50, hi: Math.max(...y.runs.map((r) => r.t)), score: side(y.runs).score.p50 };
    }),
  };
}

/** Build a card for a race. `onUpdate` gets the forecast first (if the day is within reach), then the past years. */
export async function loadRace(place: Place, date: string, race: Race, onUpdate: (d: RaceData) => void, now = Date.now(), visitorToday = localToday()): Promise<RaceData> {
  const q = `latitude=${place.lat}&longitude=${place.lon}&timezone=auto`;
  const near = daysBetween(visitorToday, date) <= RACE_REACH + 1;
  const ens = near ? ENSEMBLES.filter((m) => !m.onlyFar) : [];

  // the same week in each past year, the latest one far enough back for ERA5 to have it
  const md = date.slice(5);
  let last = Number(visitorToday.slice(0, 4));
  while (windowFor(last, md).end > addDays(visitorToday, -10)) last--;
  const windows = Array.from({ length: YEARS }, (_, i) => ({ year: last - i, ...windowFor(last - i, md) }));
  // a day either side of the week: the archive's clock can be an hour off ours, and races can start at midnight
  const ask = (w: (typeof windows)[number]) => archive(`${ARCHIVE}?${q}&models=era5&hourly=${VARS}&start_date=${addDays(w.start, -1)}&end_date=${addDays(w.end, 1)}`);
  const pastAnswers = windows.map(ask) as Promise<Answer | null>[];

  const js: (Answer | null)[] = await Promise.all(ens.map((m) => ensemble(q, m, 15, VARS)));
  // the place's clock, from an ensemble or else whichever past year answers first
  const zone = js.find((j) => j?.hourly?.time?.length) ?? (await Promise.any(pastAnswers.map((p) => p.then((j) => (j?.hourly ? j : Promise.reject())))).catch(() => null));
  if (!zone) throw new Error('weather');
  const clock = clockFor(zone.timezone, zone.utc_offset_seconds);
  const today = clock.local(now).slice(0, 10);
  if (date < today) date = today;
  const { from, to, hours } = raceTimes(clock, date, race);

  const models = ens.flatMap((m, i) => {
    const j = js[i];
    if (!j?.hourly) return [];
    const at = hourIndex(j);
    const members = membersOf(j.hourly);
    const runs = members.map((c) => runOf(c, at, from, to)).filter((r): r is Run => !!r);
    if (runs.length < members.length / 2) return [];
    const hourly = hours.map((ms): HourOf | null => {
      const k = at.get(ms);
      const col = (v: keyof Columns, plus = 0) => (k == null ? [] : members.map((c) => c[v][k + plus]).filter(num));
      const [t, w, p] = [col('temperature_2m'), col('wind_speed_10m'), col('precipitation', 1)];
      return t.length ? { temp: spread(t).p50, wind: w.length ? spread(w).p50 : NaN, rain: p.length ? Math.round((100 * p.filter((x) => x >= RAIN_MM).length) / p.length) : 0 } : null;
    });
    return [{ key: m.key, name: m.name, org: m.org, side: side(runs), hourly }];
  });

  const data: RaceData = {
    place,
    race,
    date,
    today,
    from,
    to,
    hours,
    tz: zone.timezone,
    offset: zone.utc_offset_seconds ?? 0,
    darkStart: sunElevation(place.lat, place.lon, from) < -6,
    models,
    missing: ens.filter((m) => !models.some((x) => x.key === m.key)).map((m) => m.name),
    past: null,
    pastStatus: 'loading',
  };
  if (models.length) onUpdate({ ...data });

  // --- the same hours of the same week, year by year. The archive can take half a minute over 20 of them, so the card
  // shows what it has after every five ---
  const years: Year[] = [];
  await Promise.all(
    pastAnswers.map(async (answer, i) => {
      const j = await answer;
      if (!j?.hourly) return;
      const w = windows[i];
      const at = hourIndex(j);
      const [c] = membersOf(j.hourly);
      const y: Year = { year: w.year, runs: [], hourly: hours.map(() => ({ t: [], wet: 0 })) };
      for (let day = w.start; day <= w.end; day = addDays(day, 1)) {
        const then = raceTimes(clock, day, race);
        const r = runOf(c, at, then.from, then.to);
        if (!r) continue;
        y.runs.push(r);
        y.hourly.forEach((h, n) => {
          const k = at.get(then.hours[n]);
          const t = k == null ? null : c.temperature_2m[k];
          if (!num(t)) return;
          h.t.push(t);
          if ((c.precipitation[k! + 1] ?? 0) >= RAIN_MM) h.wet++;
        });
      }
      if (!y.runs.length) return;
      years.push(y);
      if (years.length % 5 === 0 && years.length < YEARS) {
        data.past = together(years);
        onUpdate({ ...data });
      }
    }),
  );
  if (years.length < YEARS * 0.6) {
    data.past = null;
    data.pastStatus = 'failed';
    if (!models.length) throw new Error('weather');
  } else {
    data.past = together(years);
    data.pastStatus = 'ok';
  }
  onUpdate({ ...data });
  return data;
}
