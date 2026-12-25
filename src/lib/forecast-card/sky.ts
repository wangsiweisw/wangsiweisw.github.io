// Night-sky card numbers: how likely a clear sky is each night and each hour, which layer the clouds are in, how dark it
// gets and what the Moon is doing. Cloud comes from Open-Meteo; the Sun, the Moon and meteor showers are worked out here.
import { altitude, moonAltitude, moonPhase, sunElevation } from '../../scripts/astro';
import { clockFor, hourIndex, type Clock } from './clock';
import { ARCHIVE, ENSEMBLES, ensemble, localToday, store, type Lang, type Place, type Status } from './fetch';
import { getJSON } from '../open-meteo';
import { showerNear, type Shower } from './showers';
import { addDays, cardDays, climateWindows, daysBetween, type Hourly } from './stats';

/** An hour counts as clear with at most this much of the sky covered, %. */
export const CLEAR = 30;
/** Dark enough for stars: the Sun at least this many degrees below the horizon. */
const DARK = -12;
/** Last night offered, in days from today: the ECMWF ensembles run 15 days. */
export const SKY_HORIZON = 13;
/** Longest stretch of a night shown, in hours (polar nights go on and on). */
const LONGEST = 16;
const HOUR = 3600_000;

export interface SkyHour {
  ms: number;
  /** altitude of the Sun and the Moon, degrees */
  sun: number;
  moon: number;
}

/** The evening of `date` through the next morning. */
export interface Night {
  date: string;
  /** hours after dusk and before dawn (Sun 6° down), and those dark enough for stars */
  hours: SkyHour[];
  dark: SkyHour[];
  /** share of the Moon's face that is lit, 0–1, and whether it's growing */
  lit: number;
  waxing: boolean;
  /** share of the dark hours with the Moon up, 0–1 */
  moonUp: number;
}

/** % of an ensemble's members with a clear sky at a time (UTC ms). */
type ByHour = Record<number, number>;

export interface SkyData {
  place: Place;
  today: string;
  night: Night;
  nights: Night[];
  tz?: string;
  /** Open-Meteo's offset for the place, seconds */
  offset: number;
  /** % of members with a clear night, by date, and with a clear hour */
  models: { key: string; name: string; org: Record<Lang, string>; n: number; byNight: Record<string, number>; byHour: ByHour }[];
  missing: string[];
  best: { from: number; to: number; p: number } | null;
  moon: { rise: number | null; set: number | null };
  /** each model's main run through the night: cloud by layer, % */
  runs: { name: string; low: (number | null)[]; mid: (number | null)[]; high: (number | null)[] }[] | null;
  /** the runs' average air, per hour of the night: °C and km/h */
  air: { temp: (number | null)[]; dew: (number | null)[]; wind: (number | null)[] } | null;
  runsStatus: Status;
  /** how often nights at this time of year are clear, % */
  normal: number | null;
  shower: { shower: Shower; peak: number; best: SkyHour | null; alt: number } | null;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** The night that starts on the evening of `date`, by the place's own clock. */
export function nightOf(date: string, clock: Clock, lat: number, lon: number): Night {
  const noon = clock.utc(`${date}T12:00`);
  const day = Array.from({ length: 24 }, (_, i) => {
    const ms = noon + i * HOUR;
    return { ms, sun: sunElevation(lat, lon, ms) };
  });
  const deepest = day.reduce((a, b, i) => (b.sun < day[a].sun ? i : a), 0);
  const hours = day
    .filter((h, i) => h.sun < -6 && i >= deepest - LONGEST / 2 && i < deepest + LONGEST / 2)
    .map((h): SkyHour => ({ ...h, moon: moonAltitude(lat, lon, h.ms) }));
  const dark = hours.filter((h) => h.sun < DARK);
  const { lit, waxing } = moonPhase(noon + 12 * HOUR);
  return { date, hours, dark, lit, waxing, moonUp: dark.length ? dark.filter((h) => h.moon > 0).length / dark.length : 0 };
}

/** An answer's cloud cover, member by member, and where each hour is in it. */
export function cloudMembers(j: { hourly: Hourly; utc_offset_seconds?: number }): { at: Map<number, number>; cloud: (number | null)[][] } {
  const keys = Object.keys(j.hourly).filter((k) => k === 'cloud_cover' || k.startsWith('cloud_cover_member'));
  return { at: hourIndex(j), cloud: keys.map((k) => j.hourly[k] as (number | null)[]) };
}
type Clouds = ReturnType<typeof cloudMembers>;

/** % of members that are clear for at least half of the dark hours still ahead; null where the forecast doesn't reach. */
export function clearNight({ at, cloud }: Clouds, night: Night, now = -Infinity): number | null {
  const ahead = night.dark.filter((h) => h.ms + HOUR > now);
  const idx = ahead.map((h) => at.get(h.ms)).filter(num);
  let n = 0;
  let clear = 0;
  for (const m of cloud) {
    const v = idx.map((i) => m[i]).filter(num);
    if (!v.length || v.length < ahead.length / 2) continue;
    n++;
    if (v.filter((c) => c <= CLEAR).length >= v.length / 2) clear++;
  }
  return n ? Math.round((100 * clear) / n) : null;
}

/** % of members that are clear at each hour of the night still ahead. */
export function clearHours({ at, cloud }: Clouds, night: Night, now = -Infinity): ByHour {
  const out: ByHour = {};
  for (const h of night.hours) {
    const i = h.ms + HOUR > now ? at.get(h.ms) : undefined;
    const v = i == null ? [] : cloud.map((m) => m[i]).filter(num);
    if (v.length) out[h.ms] = Math.round((100 * v.filter((c) => c <= CLEAR).length) / v.length);
  }
  return out;
}

/** How much the Moon washes out the sky, 0–1: more when it's full and high. */
const glare = (night: Night, h: SkyHour) => (h.moon <= 0 ? 0 : night.lit * Math.min(1, 0.3 + h.moon / 30));

/**
 * The stretch of dark hours to go for: around the hour with the best odds of a clear, moonless sky, as long as the odds
 * stay within a fifth of that hour's (two hours at least, six at most). `p` is the chance of clear sky then, all models counting alike.
 */
export function bestHours(night: Night, models: ByHour[]): { from: number; to: number; p: number } | null {
  const hours = night.dark.map((h) => {
    const v = models.map((m) => m[h.ms]).filter(num);
    const p = v.length ? mean(v) : NaN;
    return { h, p, score: p * (1 - 0.7 * glare(night, h)) };
  });
  const ok = hours.filter((x) => num(x.p));
  if (!ok.length) return null;
  const top = ok.reduce((a, b) => (b.score > a.score ? b : a));
  let a = hours.indexOf(top);
  let b = a;
  while (b - a < 5) {
    const score = (i: number) => (hours[i] && num(hours[i].p) && (a === b || hours[i].score >= 0.8 * top.score) ? hours[i].score : -1);
    const [before, after] = [score(a - 1), score(b + 1)];
    if (before < 0 && after < 0) break;
    after >= before ? b++ : a--;
  }
  return { from: hours[a].h.ms, to: hours[b].h.ms + HOUR, p: Math.round(mean(hours.slice(a, b + 1).map((x) => x.p))) };
}

/** When the Moon crosses the horizon between dusk and dawn. */
export function moonTimes(night: Night, lat: number, lon: number): { rise: number | null; set: number | null } {
  const out: { rise: number | null; set: number | null } = { rise: null, set: null };
  if (!night.hours.length) return out;
  const step = 5 * 60_000;
  let prev = moonAltitude(lat, lon, night.hours[0].ms);
  for (let t = night.hours[0].ms + step; t <= night.hours.at(-1)!.ms + HOUR; t += step) {
    const alt = moonAltitude(lat, lon, t);
    if (prev < 0 !== alt < 0) out[prev < 0 ? 'rise' : 'set'] ??= t - step * (alt / (alt - prev));
    prev = alt;
  }
  return out;
}

const RUNS = [
  { id: 'ecmwf_aifs025_single', name: 'AIFS' },
  { id: 'ecmwf_ifs025', name: 'IFS' },
  { id: 'gfs_seamless', name: 'GFS' },
];

/**
 * Build a card for the night of `date`. `onUpdate` gets it as it fills in: the ensembles first, then the main runs
 * (cloud layers, temperature, wind) and how often this time of year is clear.
 */
export async function loadSky(place: Place, date: string, onUpdate: (d: SkyData) => void, now = Date.now()): Promise<SkyData> {
  const { lat, lon } = place;
  const q = `latitude=${lat}&longitude=${lon}&timezone=auto`;
  const ens = ENSEMBLES.filter((m) => !m.onlyFar);
  const js = await Promise.all(ens.map((m) => ensemble(q, m, 15, 'cloud_cover')));
  const first = js.find((j) => j?.hourly?.time?.length);
  if (!first) throw new Error('forecast');
  const offset: number = first.utc_offset_seconds ?? 0;
  const clock = clockFor(first.timezone, offset);
  const today = clock.local(now).slice(0, 10);

  // "tonight" there: the night that began yesterday evening counts until its dawn
  const over = (n: Night) => (n.hours.at(-1)?.ms ?? clock.utc(`${n.date}T23:00`)) + HOUR <= now;
  const start = over(nightOf(addDays(today, -1), clock, lat, lon)) ? today : addDays(today, -1);
  if (date < start) date = start;
  const nights = cardDays(start, date, date, daysBetween(start, addDays(today, SKY_HORIZON))).map((d) => nightOf(d, clock, lat, lon));
  const night = nights.find((n) => n.date === date)!;

  const models = ens.flatMap((m, i) => {
    if (!js[i]?.hourly) return [];
    const c = cloudMembers(js[i]);
    const byNight = Object.fromEntries(nights.map((n) => [n.date, clearNight(c, n, now)] as const).filter((x): x is [string, number] => x[1] != null));
    const byHour = clearHours(c, night, now);
    if (!Object.keys(byNight).length && !Object.keys(byHour).length) return [];
    return [{ key: m.key, name: m.name, org: m.org, n: c.cloud.length, byNight, byHour }];
  });
  if (!models.length) throw new Error('forecast');

  const mid = night.hours.length ? night.hours[Math.floor(night.hours.length / 2)].ms : clock.utc(`${addDays(date, 1)}T00:00`);
  const near = showerNear(mid);
  const radiant = near && night.dark.map((h) => ({ h, alt: altitude(near.shower.ra, near.shower.dec, lat, lon, h.ms) })).sort((a, b) => b.alt - a.alt)[0];
  const data: SkyData = {
    place,
    today,
    night,
    nights,
    tz: first.timezone,
    offset,
    models,
    missing: ens.filter((m) => !models.some((x) => x.key === m.key)).map((m) => m.name),
    best: bestHours(night, models.map((m) => m.byHour)),
    moon: moonTimes(night, lat, lon),
    runs: null,
    air: null,
    runsStatus: 'loading',
    normal: null,
    shower: near && { ...near, best: radiant?.h ?? null, alt: radiant?.alt ?? 0 },
  };
  onUpdate({ ...data });
  await Promise.all([loadRuns(data, q, onUpdate), loadNormal(data, q, onUpdate)]);
  return data;
}

async function loadRuns(data: SkyData, q: string, onUpdate: (d: SkyData) => void) {
  const vars = ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m', 'dew_point_2m', 'wind_speed_10m'];
  const { date, hours } = data.night;
  const j = await getJSON(
    `https://api.open-meteo.com/v1/forecast?${q}&models=${RUNS.map((r) => r.id).join(',')}&hourly=${vars.join(',')}&start_date=${date}&end_date=${addDays(date, 1)}`,
  );
  if (!j?.hourly) {
    data.runsStatus = 'failed';
    return onUpdate({ ...data });
  }
  const at = hourIndex(j);
  const col = (name: string, id: string) => hours.map((h) => (j.hourly[`${name}_${id}`]?.[at.get(h.ms) ?? -1] ?? null) as number | null);
  const average = (name: string) => {
    const cols = RUNS.map((r) => col(name, r.id));
    return hours.map((_, i) => {
      const v = cols.map((c) => c[i]).filter(num);
      return v.length ? mean(v) : null;
    });
  };
  data.runs = RUNS.map((r) => ({ name: r.name, low: col('cloud_cover_low', r.id), mid: col('cloud_cover_mid', r.id), high: col('cloud_cover_high', r.id) })).filter((r) =>
    [...r.low, ...r.high].some(num),
  );
  data.air = { temp: average('temperature_2m'), dew: average('dew_point_2m'), wind: average('wind_speed_10m') };
  data.runsStatus = 'ok';
  onUpdate({ ...data });
}

/** Clear nights within a week of this date over the past 20 years (ERA5), counted the same way as the forecast's. */
async function loadNormal(data: SkyData, q: string, onUpdate: (d: SkyData) => void) {
  const { lat, lon } = data.place;
  const { date } = data.night;
  const key = `fxsky1:${lat.toFixed(2)},${lon.toFixed(2)}:${date.slice(5)}`;
  const cached = store.get<number>(key, 30 * 86_400_000);
  if (cached == null) {
    const windows = climateWindows([date, addDays(date, 1)], data.today);
    const blocks = await Promise.all(windows.map((w) => getJSON(`${ARCHIVE}?${q}&models=era5&hourly=cloud_cover&start_date=${w.start}&end_date=${w.end}`)));
    const ok = blocks.filter((b) => b?.hourly?.time?.length);
    if (ok.length < windows.length * 0.75) return;
    const nights: number[] = [];
    for (const b of ok) {
      const c = cloudMembers(b);
      const clock = clockFor(undefined, b.utc_offset_seconds);
      const from = b.hourly.time[0].slice(0, 10);
      // the last day has no morning after it
      for (let i = 0; i < daysBetween(from, b.hourly.time.at(-1).slice(0, 10)); i++) {
        const p = clearNight(c, nightOf(addDays(from, i), clock, lat, lon));
        if (p != null) nights.push(p);
      }
    }
    if (nights.length < 30) return;
    data.normal = Math.round(mean(nights));
    store.set(key, data.normal);
  } else data.normal = cached;
  onUpdate({ ...data });
}
