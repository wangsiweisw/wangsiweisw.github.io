// Night-sky card numbers: how likely a clear sky is each night and each hour, which layer the clouds are in, how dark it
// gets and what the Moon is doing. Cloud comes from Open-Meteo; the Sun, the Moon and meteor showers are worked out here.
import { altitude, moonAltitude, moonPhase, sunElevation } from '../../scripts/astro';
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

export interface SkyHour {
  /** local time, "2026-12-24T22:00" */
  time: string;
  ms: number;
  /** altitude of the Sun and the Moon, degrees */
  sun: number;
  moon: number;
}

/** The evening of `date` through the next morning. */
export interface Night {
  date: string;
  /** hours after dusk and before dawn (Sun 6° down) */
  hours: SkyHour[];
  dark: SkyHour[];
  /** share of the Moon's face that is lit, 0–1, and whether it's growing */
  lit: number;
  waxing: boolean;
  /** share of the dark hours with the Moon up, 0–1 */
  moonUp: number;
}

export interface SkyData {
  place: Place;
  today: string;
  night: Night;
  nights: Night[];
  /** local time minus UTC, ms */
  offset: number;
  /** % of members with a clear night, by date, and with a clear hour, by local time */
  models: { key: string; name: string; org: Record<Lang, string>; n: number; byNight: Record<string, number>; byHour: Record<string, number> }[];
  missing: string[];
  best: { from: string; to: string; p: number } | null;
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
const HOUR = 3600_000;

/** The night that starts on the evening of `date`, for a place whose clock is `offset` ms ahead of UTC. */
export function nightOf(date: string, offset: number, lat: number, lon: number): Night {
  const noon = Date.parse(`${date}T12:00:00Z`);
  const hours = Array.from({ length: 24 }, (_, i): SkyHour => {
    const local = noon + i * HOUR;
    const ms = local - offset;
    return { time: new Date(local).toISOString().slice(0, 16), ms, sun: sunElevation(lat, lon, ms), moon: moonAltitude(lat, lon, ms) };
  }).filter((h) => h.sun < -6);
  const dark = hours.filter((h) => h.sun < DARK);
  const { lit, waxing } = moonPhase(noon + 12 * HOUR - offset);
  return { date, hours, dark, lit, waxing, moonUp: dark.length ? dark.filter((h) => h.moon > 0).length / dark.length : 0 };
}

/** Each member's cloud cover by local time. */
function members(h: Hourly): { at: Map<string, number>; cloud: (number | null)[][] } {
  const keys = Object.keys(h).filter((k) => k === 'cloud_cover' || k.startsWith('cloud_cover_member'));
  return { at: new Map(h.time.map((t, i) => [t, i])), cloud: keys.map((k) => h[k] as (number | null)[]) };
}

/** % of members that are clear for at least half of the dark hours; null where the forecast doesn't cover the night. */
export function clearNight(h: Hourly, night: Night): number | null {
  const { at, cloud } = members(h);
  const idx = night.dark.map((x) => at.get(x.time)).filter(num);
  let n = 0;
  let clear = 0;
  for (const m of cloud) {
    const v = idx.map((i) => m[i]).filter(num);
    if (!v.length || v.length < night.dark.length / 2) continue;
    n++;
    if (v.filter((c) => c <= CLEAR).length >= v.length / 2) clear++;
  }
  return n ? Math.round((100 * clear) / n) : null;
}

/** % of members that are clear at each hour of the night. */
export function clearHours(h: Hourly, night: Night): Record<string, number> {
  const { at, cloud } = members(h);
  const out: Record<string, number> = {};
  for (const x of night.hours) {
    const i = at.get(x.time);
    const v = i == null ? [] : cloud.map((m) => m[i]).filter(num);
    if (v.length) out[x.time] = Math.round((100 * v.filter((c) => c <= CLEAR).length) / v.length);
  }
  return out;
}

/** How much the Moon washes out the sky, 0–1: more when it's full and high. */
const glare = (night: Night, h: SkyHour) => (h.moon <= 0 ? 0 : night.lit * Math.min(1, 0.3 + h.moon / 30));

/**
 * The stretch of dark hours to go for: around the hour with the best odds of a clear, moonless sky, as long as the odds
 * stay within a fifth of that hour's (six hours at most). `p` is the chance of clear sky then, all models counting alike.
 */
export function bestHours(night: Night, byHour: Record<string, number>[]): { from: string; to: string; p: number } | null {
  const hours = night.dark.map((h) => {
    const v = byHour.map((m) => m[h.time]).filter(num);
    const p = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
    return { h, p, score: p * (1 - 0.7 * glare(night, h)) };
  });
  const ok = hours.filter((x) => num(x.p));
  if (!ok.length) return null;
  const top = ok.reduce((a, b) => (b.score > a.score ? b : a));
  const good = (x: (typeof hours)[number] | undefined) => !!x && num(x.p) && x.score >= 0.8 * top.score;
  let a = hours.indexOf(top);
  let b = a;
  while (b - a < 5) {
    const [l, r] = [good(hours[a - 1]) ? hours[a - 1].score : -1, good(hours[b + 1]) ? hours[b + 1].score : -1];
    if (l < 0 && r < 0) break;
    r >= l ? b++ : a--;
  }
  const span = hours.slice(a, b + 1).filter((x) => num(x.p));
  return {
    from: hours[a].h.time,
    to: new Date(Date.parse(`${hours[b].h.time}:00Z`) + HOUR).toISOString().slice(0, 16),
    p: Math.round(span.reduce((s, x) => s + x.p, 0) / span.length),
  };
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
 * Build a card for the night of `night`. `onUpdate` gets it as it fills in: the ensembles first, then the main runs
 * (cloud layers, temperature, wind) and how often this time of year is clear.
 */
export async function loadSky(place: Place, night: string, onUpdate: (d: SkyData) => void, today = localToday()): Promise<SkyData> {
  const { lat, lon } = place;
  const q = `latitude=${lat}&longitude=${lon}&timezone=auto`;
  const ens = ENSEMBLES.filter((m) => !m.onlyFar);
  const js = await Promise.all(ens.map((m) => ensemble(q, m, 15, 'cloud_cover')));
  const first = js.find((j) => j?.hourly?.time?.length);
  if (!first) throw new Error('forecast');
  const offset = (first.utc_offset_seconds ?? 0) * 1000;
  // the place's own today; the night that began yesterday evening still counts until dawn
  const placeToday = (first.hourly.time[0] as string).slice(0, 10);
  if (night < addDays(placeToday, -1)) night = placeToday;
  const dates = cardDays(night < placeToday ? night : placeToday, night, night, SKY_HORIZON + (night < placeToday ? 1 : 0));
  const nights = dates.map((d) => nightOf(d, offset, lat, lon));
  const chosen = nights.find((n) => n.date === night)!;

  const models = ens.flatMap((m, i) => {
    const h = js[i]?.hourly as Hourly | undefined;
    if (!h) return [];
    const byNight = Object.fromEntries(nights.map((n) => [n.date, clearNight(h, n)] as const).filter((x): x is [string, number] => x[1] != null));
    const byHour = clearHours(h, chosen);
    if (!Object.keys(byNight).length && !Object.keys(byHour).length) return [];
    return [{ key: m.key, name: m.name, org: m.org, n: members(h).cloud.length, byNight, byHour }];
  });
  if (!models.length) throw new Error('forecast');

  const mid = chosen.dark.length ? chosen.dark[Math.floor(chosen.dark.length / 2)].ms : Date.parse(`${night}T24:00:00Z`) - offset;
  const near = showerNear(mid);
  const radiant = near && chosen.dark.map((h) => ({ h, alt: altitude(near.shower.ra, near.shower.dec, lat, lon, h.ms) })).sort((a, b) => b.alt - a.alt)[0];
  const data: SkyData = {
    place,
    today: placeToday,
    night: chosen,
    nights,
    offset,
    models,
    missing: ens.filter((m) => !models.some((x) => x.key === m.key)).map((m) => m.name),
    best: bestHours(chosen, models.map((m) => m.byHour)),
    moon: moonTimes(chosen, lat, lon),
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
  const at = new Map((j.hourly.time as string[]).map((t, i) => [t, i]));
  const col = (name: string, id: string) => hours.map((h) => (j.hourly[`${name}_${id}`]?.[at.get(h.time) ?? -1] ?? null) as number | null);
  const mean = (name: string) => {
    const cols = RUNS.map((r) => col(name, r.id));
    return hours.map((_, i) => {
      const v = cols.map((c) => c[i]).filter(num);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    });
  };
  data.runs = RUNS.map((r) => ({ name: r.name, low: col('cloud_cover_low', r.id), mid: col('cloud_cover_mid', r.id), high: col('cloud_cover_high', r.id) })).filter((r) => [...r.low, ...r.high].some(num));
  data.air = { temp: mean('temperature_2m'), dew: mean('dew_point_2m'), wind: mean('wind_speed_10m') };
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
    const ok = blocks.filter((b) => b?.hourly);
    if (ok.length < windows.length * 0.75) return;
    let n = 0;
    let clear = 0;
    for (const b of ok) {
      const days = daysBetween(b.hourly.time[0].slice(0, 10), b.hourly.time.at(-1).slice(0, 10));
      for (let i = 0; i < days; i++) {
        const p = clearNight(b.hourly, nightOf(addDays(b.hourly.time[0].slice(0, 10), i), (b.utc_offset_seconds ?? 0) * 1000, lat, lon));
        if (p != null) (n++, (clear += p / 100));
      }
    }
    if (n < 30) return;
    data.normal = Math.round((100 * clear) / n);
    store.set(key, data.normal);
  } else data.normal = cached;
  onUpdate({ ...data });
}
