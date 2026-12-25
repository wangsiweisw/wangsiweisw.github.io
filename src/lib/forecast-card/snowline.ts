// Rain or snow in mountains. A model's own snowfall is for its own ground, smoothed over 25 km or more, which can sit
// hundreds of metres above or below a valley or a pass. So where the land rises and falls, every model's precipitation is
// split by the same rule at the height asked for, from the wet-bulb temperature: what a flake falling through the air feels.
import type { Hourly, SnowRule } from './stats';

/** Air cools this much per metre up, °C. */
const LAPSE = 0.0065;
/** Open-Meteo's own conversion: 7 cm of snow per 10 mm of water. */
const CM_PER_MM = 0.7;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Saturation vapour pressure over water, hPa (Magnus). */
const es = (t: number) => 6.1094 * Math.exp((17.625 * t) / (t + 243.04));
const slope = (t: number) => (es(t) * 4283.58) / (t + 243.04) ** 2;
/** Air pressure at a height, hPa (standard atmosphere). */
const pressure = (m: number) => 1013.25 * (1 - 2.25577e-5 * Math.max(-400, Math.min(9000, m))) ** 5.2559;
const PSY = 6.65e-4;

/** Relative humidity, 0–1, from temperature and dew point. */
export const humidity = (t: number, td: number) => Math.max(0.01, Math.min(1, es(td) / es(t)));

/** Wet-bulb temperature, °C: the psychrometer equation, solved in a few Newton steps. */
export function wetBulb(t: number, rh: number, hPa = 1013.25): number {
  const g = PSY * hPa;
  const e = rh * es(t);
  let w = t - 5 * (1 - rh);
  for (let i = 0; i < 5; i++) w -= (es(w) - g * (t - w) - e) / (slope(w) + g);
  return w;
}

/**
 * Share of precipitation that falls as snow at a wet-bulb temperature: Wang et al. (2019), as used in the Noah-MP land
 * model. All snow below about −1 °C, half at +0.8 °C, all rain above about +3 °C.
 */
export const snowShare = (tw: number) => 1 / (1 + 6.99e-5 * Math.exp(2 * (tw + 3.97)));
const HALF = Math.log(1 / 6.99e-5) / 2 - 3.97;

/** Temperature at which half of the precipitation is snow, for each whole percent of humidity. */
const halfAt: number[] = [];
function halfTemp(rh: number): number {
  const k = Math.round(rh * 100);
  if (halfAt[k] == null) {
    const g = PSY * 900;
    let t = HALF + 1;
    for (let i = 0; i < 8; i++) t -= ((k / 100) * es(t) + g * (t - HALF) - es(HALF)) / ((k / 100) * slope(t) + g);
    halfAt[k] = t;
  }
  return halfAt[k];
}

/** Splits an hour's precipitation at `rise` metres above the place its temperatures are for, whose height is `here`. */
export const snowAt =
  (here: number, rise = 0): SnowRule =>
  (p, t, td, own) => {
    if (td == null) return own ?? 0;
    if (!p) return 0;
    return p * CM_PER_MM * snowShare(wetBulb(t - LAPSE * rise, humidity(t, td), pressure(here + rise)));
  };

/** A member's hours with precipitation: temperature at the place (°C), humidity (0–1) and mm. */
export type Wet = { t: number; rh: number; p: number }[];

/** Every member's wet hours over some days; null if this model came without dew points. */
export function wetHours(h: Hourly, days: string[]): Wet[] | null {
  const want = new Set(days);
  const idx = h.time.map((t, i) => (want.has(t.slice(0, 10)) ? i : -1)).filter((i) => i >= 0);
  const members = Object.keys(h).filter((k) => k === 'precipitation' || k.startsWith('precipitation_member'));
  let dew = false;
  const out = members.map((k) => {
    const s = k.slice('precipitation'.length);
    const [P, T, D] = [h[k], h[`temperature_2m${s}`] ?? [], h[`dew_point_2m${s}`] ?? []] as (number | null)[][];
    return idx.flatMap((i) => {
      const [p, t, td] = [P[i], T[i], D[i]];
      if (num(td)) dew = true;
      return num(p) && p > 0 && num(t) && num(td) ? [{ t, rh: humidity(t, td), p }] : [];
    });
  });
  return dew ? out : null;
}

const quantile = (v: number[], q: number) => {
  const s = [...v].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
export type Spread = [p10: number, p50: number, p90: number];
const spread = (v: number[]): Spread => [quantile(v, 0.1), quantile(v, 0.5), quantile(v, 0.9)];

/** New snow over those hours at a height, cm: 10th, 50th and 90th percentile of the members' totals. */
export function snowTotals(members: Wet[], here: number, at: number): Spread {
  const hPa = pressure(at);
  return spread(members.map((m) => m.reduce((a, x) => a + x.p * CM_PER_MM * snowShare(wetBulb(x.t - LAPSE * (at - here), x.rh, hPa)), 0)));
}

/** All precipitation over those hours, mm. */
export const waterTotals = (members: Wet[]): Spread => spread(members.map((m) => m.reduce((a, x) => a + x.p, 0)));

/**
 * The snow line, m: the height where half of what falls is snow, averaged over each member's wet hours by how much falls
 * in them. Members with under a millimetre don't count, and at least a fifth of them must. 10th, 50th and 90th percentile.
 */
export function snowLine(members: Wet[], here: number): Spread | null {
  const lines = members.flatMap((m) => {
    const water = m.reduce((a, x) => a + x.p, 0);
    return water >= 1 ? [here + m.reduce((a, x) => a + (x.p * (x.t - halfTemp(x.rh))) / LAPSE, 0) / water] : [];
  });
  return lines.length && lines.length >= members.length / 5 ? spread(lines) : null;
}

/** The place's own height and the lowest and highest ground around it, m. */
export type Terrain = { here: number; lo: number; hi: number };
/** Land counts as mountains from this much between its lowest and highest points. */
export const RELIEF = 400;

/** Points about 12 and 24 km out in every direction, to see how much the land rises and falls. */
export function around(lat: number, lon: number): { lats: string; lons: string } {
  const pts = [-2, -1, 0, 1, 2].flatMap((i) => [-2, -1, 0, 1, 2].map((j) => [lat + i * 0.108, lon + (j * 0.108) / Math.max(0.15, Math.cos((lat * Math.PI) / 180))]));
  const ok = pts.map(([a, b]) => [Math.max(-90, Math.min(90, a)), ((((b + 180) % 360) + 360) % 360) - 180]);
  return { lats: ok.map((p) => p[0].toFixed(3)).join(','), lons: ok.map((p) => p[1].toFixed(3)).join(',') };
}

/** Heights to compare, highest first: the place's own and up to five round ones (in ft or m) across the land around it. */
export function levels({ here, lo, hi }: Terrain, feet: boolean): number[] {
  const unit = feet ? 0.3048 : 1;
  const every = (step: number) => {
    const out: number[] = [];
    for (let z = Math.max(1, Math.ceil(lo / unit / step)) * step; z * unit <= hi; z += step) out.push(z * unit);
    return out;
  };
  const steps = feet ? [500, 1000, 2000, 3000, 5000] : [200, 500, 1000, 2000];
  const step = steps.find((s) => every(s).length <= 5) ?? steps.at(-1)!;
  return [...every(step).filter((z) => Math.abs(z - here) > 0.3 * step * unit), here].sort((a, b) => b - a);
}
