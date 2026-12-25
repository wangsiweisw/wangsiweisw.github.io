// Where the forecast map's numbers come from.
//  - CitySource and WorldSource: fields cut from the latest AIFS / IFS / GFS runs by scripts/forecast-data/build.py in CI
//    and served from /fx/ with the site (no third-party requests, no quotas). 0.5° around the listed cities, 1° in tiles
//    for everywhere else.
//  - LiveSource: the older fallback, a coarse grid of points from Open-Meteo, used when /fx/ is missing or stale.
// All expose fields as one Float32Array (rows × cols, north-west first) per frame of a shared timeline.

import { getJSON } from '../lib/open-meteo';

export type ModelKey = 'aifs' | 'ifs' | 'gfs';
export type FieldName =
  | 't2m' | 'tp6' | 'u10' | 'v10' | 'msl' | 'z500' | 'tptot' | 'sw' | 'tcc'
  // stargazing: cloud by layer, water vapour column (mm), dew point (°C), 250 hPa jet speed (km/h)
  | 'lcc' | 'mcc' | 'hcc' | 'tcw' | 'd2m' | 'jet';
export type City = { id: string; name: string; lat: number; lon: number; detail?: string; tz?: string };
export type Box = { s: number; n: number; w: number; e: number };

export interface FxSource {
  kind: 'pre' | 'live';
  /** spacing of the data's own grid, degrees */
  res: number;
  rows: number;
  cols: number;
  lats: number[]; // north → south
  lons: number[]; // west → east
  time: number[]; // valid times, UTC ms
  stepHours: number; // precipitation accumulation period of tp6
  runs: Partial<Record<ModelKey, number>>; // model run times, UTC ms
  has(field: FieldName): boolean;
  /** frames for the timeline (tptot: a single frame); null if it can't be loaded */
  load(field: FieldName, model: ModelKey): Promise<Float32Array[] | null>;
}

const HOUR = 3600_000;

// --- precomputed ------------------------------------------------------------------------------------------------

type Scale = 'linear' | 'sqrt';
type Runs = Record<string, { run: string }>;
type Manifest = {
  generated: string;
  res: number;
  steps: number[];
  cities: Record<string, Box & { rows: number; cols: number }>;
  models: Record<string, { run: string; files: Record<string, { file: string; lo: number; hi: number; scale: Scale }> }>;
};
/** The world in tiles of `tile` rows × columns, numbered west to east from the north-west corner (n, w). */
export type World = {
  generated: string;
  res: number;
  steps: number[];
  n: number;
  w: number;
  rows: number;
  cols: number;
  tile: [number, number];
  models: Record<string, { run: string; fields: Record<string, { scale: Scale; range: [number, number][] }> }>;
};

const listings = new Map<string, Promise<any>>();
/** What's in /fx/, if it's there and recent (CI refreshes it a few times a day). */
async function listing<T extends { generated: string }>(name: string): Promise<T | null> {
  if (!listings.has(name))
    listings.set(
      name,
      fetch(`/fx/${name}.json`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    );
  const m = (await listings.get(name)) as T | null;
  return m && Date.now() - Date.parse(m.generated) < 30 * HOUR ? m : null;
}

/** decode an 8-bit grayscale PNG to its raw pixel values */
async function pixels(url: string): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas');
  cv.width = bmp.width;
  cv.height = bmp.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  return { data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, width: bmp.width, height: bmp.height };
}

/** What the precomputed sources share: a timeline starting at the newest run, and each field read once. */
abstract class Precomputed implements FxSource {
  kind = 'pre' as const;
  stepHours = 6;
  abstract res: number;
  abstract rows: number;
  abstract cols: number;
  abstract lats: number[];
  abstract lons: number[];
  time: number[];
  runs: Partial<Record<ModelKey, number>> = {};
  private offset: Partial<Record<ModelKey, number>> = {}; // frames to skip so every model starts at time[0]
  private cache = new Map<string, Promise<Float32Array[] | null>>();

  constructor(steps: number[], models: Runs) {
    for (const [k, v] of Object.entries(models)) this.runs[k as ModelKey] = Date.parse(v.run);
    const start = Math.max(...Object.values(this.runs));
    const stepMs = (steps[1] - steps[0]) * HOUR;
    let frames = steps.length;
    for (const [k, run] of Object.entries(this.runs)) {
      const off = Math.round((start - run) / stepMs);
      this.offset[k as ModelKey] = off;
      frames = Math.min(frames, steps.length - off);
    }
    this.time = Array.from({ length: frames }, (_, i) => start + i * stepMs);
  }

  abstract has(field: FieldName): boolean;
  /** every frame of the run */
  protected abstract read(field: FieldName, model: ModelKey): Promise<Float32Array[] | null>;

  load(field: FieldName, model: ModelKey) {
    const key = `${field}/${model}`;
    if (!this.cache.has(key))
      this.cache.set(
        key,
        this.read(field, model)
          .catch(() => null)
          .then((all) => {
            if (!all) this.cache.delete(key); // so "Try again" really tries again
            const off = this.offset[model] ?? 0;
            return all && field !== 'tptot' ? all.slice(off, off + this.time.length) : all;
          }),
      );
    return this.cache.get(key)!;
  }
}

/** The number a pixel stands for, by its 0–255 value. */
const unpack = (lo: number, hi: number, scale: Scale) =>
  Float32Array.from({ length: 256 }, (_, px) => (scale === 'sqrt' ? (px / 255) ** 2 * hi : lo + (px / 255) * (hi - lo)));

class CitySource extends Precomputed {
  res: number;
  rows: number;
  cols: number;
  lats: number[];
  lons: number[];

  constructor(
    private m: Manifest,
    private city: string,
  ) {
    super(m.steps, m.models);
    const g = m.cities[city];
    this.res = m.res;
    this.rows = g.rows;
    this.cols = g.cols;
    this.lats = Array.from({ length: g.rows }, (_, i) => g.n - i * m.res);
    this.lons = Array.from({ length: g.cols }, (_, i) => g.w + i * m.res);
  }

  has(field: FieldName) {
    return Object.values(this.m.models).some((v) => `${this.city}/${field}` in v.files);
  }

  protected async read(field: FieldName, model: ModelKey) {
    const meta = this.m.models[model]?.files[`${this.city}/${field}`];
    if (!meta) return null;
    const { data, height } = await pixels(`/fx/${meta.file}?${Date.parse(this.m.generated)}`);
    const value = unpack(meta.lo, meta.hi, meta.scale);
    const n = this.rows * this.cols;
    // gray: red, green and blue are the same
    return Array.from({ length: Math.floor(height / this.rows) }, (_, f) => Float32Array.from({ length: n }, (_, i) => value[data[(f * n + i) * 4]]));
  }
}

/**
 * A grid with a point halfway between every two, on a smooth curve through the four nearest and never beyond them, so a
 * coarse field doesn't look like squares.
 */
export function refine(f: Float32Array, rows: number, cols: number): Float32Array {
  /** every line of `n` values `step` apart, `count` lines `next` apart, stretched to 2n − 1 */
  const along = (src: Float32Array, n: number, count: number, step: number, next: number, outStep: number, outNext: number, size: number) => {
    const out = new Float32Array(size);
    for (let l = 0; l < count; l++)
      for (let i = 0; i < n; i++) {
        const at = (k: number) => src[l * next + Math.max(0, Math.min(n - 1, k)) * step];
        out[l * outNext + 2 * i * outStep] = at(i);
        if (i === n - 1) break;
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        out[l * outNext + (2 * i + 1) * outStep] = Math.max(Math.min(a, b, c, d), Math.min(Math.max(a, b, c, d), (9 * (b + c) - a - d) / 16));
      }
    return out;
  };
  const C = 2 * cols - 1;
  const wide = along(f, cols, rows, 1, cols, 1, C, rows * C);
  return along(wide, rows, C, C, 1, C, 1, (2 * rows - 1) * C);
}

/** A region of the world, put together from the tiles it touches. It may cross the date line. */
export class WorldSource extends Precomputed {
  res: number;
  rows: number;
  cols: number;
  lats: number[];
  lons: number[];
  /** the region in the world's own rows and columns */
  private part: { r0: number; c0: number; rows: number; cols: number };

  constructor(
    private w: World,
    box: Box,
  ) {
    super(w.steps, w.models);
    this.res = w.res;
    const r0 = Math.max(0, Math.floor((w.n - box.n) / w.res));
    const c0 = Math.floor((box.w - w.w) / w.res);
    const rows = Math.min(w.rows - 1, Math.ceil((w.n - box.s) / w.res)) - r0 + 1;
    const cols = Math.min(w.cols, Math.ceil((box.e - w.w) / w.res) - c0 + 1);
    this.part = { r0, c0, rows, cols };
    // shown at twice the detail, filled in smoothly
    this.rows = 2 * rows - 1;
    this.cols = 2 * cols - 1;
    this.lats = Array.from({ length: this.rows }, (_, i) => w.n - (r0 + i / 2) * w.res);
    this.lons = Array.from({ length: this.cols }, (_, i) => w.w + (c0 + i / 2) * w.res);
  }

  static covers(w: World, box: Box) {
    return box.n <= w.n && box.s >= w.n - (w.rows - 1) * w.res;
  }

  has(field: FieldName) {
    return Object.values(this.w.models).some((v) => field in v.fields);
  }

  protected async read(field: FieldName, model: ModelKey) {
    const { w } = this;
    const { r0, c0, rows, cols } = this.part;
    const meta = w.models[model]?.fields[field];
    if (!meta) return null;
    const [th, tw] = w.tile;
    // for each point of the region, its tile and its place in it
    const at = Array.from({ length: rows * cols }, (_, i) => {
      const r = r0 + Math.floor(i / cols);
      const c = (((c0 + (i % cols)) % w.cols) + w.cols) % w.cols;
      return { tile: Math.floor(r / th) * (w.cols / tw) + Math.floor(c / tw), px: (r % th) * tw + (c % tw) };
    });
    const tiles = new Map(
      await Promise.all(
        [...new Set(at.map((p) => p.tile))].map(async (k) => {
          const { data, height } = await pixels(`/fx/world/${model}-${field}-${k}.png?${Date.parse(w.generated)}`);
          return [k, { data, frames: Math.floor(height / th), value: unpack(...meta.range[k], meta.scale) }] as const;
        }),
      ),
    );
    const frames = Math.min(...[...tiles.values()].map((t) => t.frames));
    return Array.from({ length: frames }, (_, f) => {
      const region = Float32Array.from(at, ({ tile, px }) => {
        const t = tiles.get(tile)!;
        return t.value[t.data[(f * th * tw + px) * 4]];
      });
      return refine(region, rows, cols);
    });
  }
}

// --- live (Open-Meteo) fallback ---------------------------------------------------------------------------------

const LIVE_MODELS: Record<ModelKey, string> = { aifs: 'ecmwf_aifs025_single', ifs: 'ecmwf_ifs025', gfs: 'gfs_global' };
const LIVE_KEYS = Object.keys(LIVE_MODELS) as ModelKey[];
const ROWS = 16;
const COLS = 20;
type Raw = { time: number[]; v: Record<string, (number | null)[]>[] };

/** Save to localStorage; if it's full, drop other map entries (they're ~1 MB each) and try once more. */
function store(key: string, value: string) {
  const drop = (keep: (k: string) => boolean) => {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith('fxmap') && !keep(k)) localStorage.removeItem(k);
    }
  };
  try {
    drop((k) => {
      try {
        return Date.now() - (JSON.parse(localStorage.getItem(k) ?? '{}').t ?? 0) < HOUR;
      } catch {
        return false;
      }
    });
    localStorage.setItem(key, value);
  } catch {
    try {
      drop((k) => k === key);
      localStorage.setItem(key, value);
    } catch {}
  }
}

class LiveSource implements FxSource {
  kind = 'live' as const;
  stepHours = 3;
  res: number;
  rows = ROWS;
  cols = COLS;
  lats: number[];
  lons: number[];
  time: number[] = [];
  runs = {};
  private raws = new Map<string, Promise<Raw | null>>();

  constructor(private box: Box) {
    this.res = (box.n - box.s) / (ROWS - 1);
    this.lats = Array.from({ length: ROWS }, (_, i) => +(box.n - (i * (box.n - box.s)) / (ROWS - 1)).toFixed(2));
    this.lons = Array.from({ length: COLS }, (_, i) => +(box.w + (i * (box.e - box.w)) / (COLS - 1)).toFixed(2));
  }

  has(field: FieldName) {
    return ['t2m', 'tp6', 'u10', 'v10'].includes(field);
  }

  /** the temperature/precipitation request also sets the timeline */
  async init() {
    const raw = await this.raw('tp');
    if (raw) this.time = raw.time.map((s) => s * 1000);
    return !!raw;
  }

  private raw(tag: 'tp' | 'wind') {
    if (!this.raws.has(tag)) this.raws.set(tag, this.fetch(tag === 'tp' ? ['temperature_2m', 'precipitation'] : ['wind_speed_10m', 'wind_direction_10m'], tag));
    return this.raws.get(tag)!;
  }

  /** all grid points and models in one request; cached an hour in localStorage */
  private async fetch(vars: string[], tag: string): Promise<Raw | null> {
    const b = this.box;
    const r = (x: number) => Math.round(x);
    const key = `fxmap6-${tag}-${r(b.s)},${r(b.n)},${r(b.w)},${r(b.e)}-${ROWS}x${COLS}`;
    try {
      const cached = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (cached && Date.now() - cached.t < HOUR) return cached.raw;
    } catch {}
    const qLat: number[] = [];
    const qLon: number[] = [];
    const wrap = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
    for (const la of this.lats) for (const lo of this.lons) (qLat.push(la), qLon.push(+wrap(lo).toFixed(2)));
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${qLat}&longitude=${qLon}&hourly=${vars.join(',')}` +
      `&models=${LIVE_KEYS.map((k) => LIVE_MODELS[k]).join(',')}&forecast_days=10&temporal_resolution=hourly_3&timeformat=unixtime`;
    const data = await getJSON(url);
    if (!data?.[0]?.hourly) return null;
    const raw: Raw = {
      time: data[0].hourly.time,
      v: data.map((d: any) => Object.fromEntries(LIVE_KEYS.flatMap((k) => vars.map((name) => [`${name}_${k}`, d.hourly[`${name}_${LIVE_MODELS[k]}`]])))),
    };
    store(key, JSON.stringify({ t: Date.now(), raw }));
    return raw;
  }

  async load(field: FieldName, model: ModelKey): Promise<Float32Array[] | null> {
    if (!this.has(field)) return null;
    const raw = await this.raw(field === 'u10' || field === 'v10' ? 'wind' : 'tp');
    if (!raw) return null;
    const col = (name: string) =>
      Array.from({ length: raw.time.length }, (_, t) => Float32Array.from(raw.v, (loc) => loc[`${name}_${model}`]?.[t] ?? NaN));
    if (field === 't2m') return col('temperature_2m');
    if (field === 'tp6') return col('precipitation');
    // speed + "blowing from" direction → components of the flow (km/h)
    const sp = col('wind_speed_10m');
    const dir = col('wind_direction_10m');
    return sp.map((f, t) =>
      f.map((s, i) => {
        const rad = (dir[t][i] * Math.PI) / 180;
        return field === 'u10' ? -s * Math.sin(rad) : -s * Math.cos(rad);
      }),
    );
  }
}

/** the region shown for a city (the precomputed data covers the same area) */
export function regionFor(c: City): Box {
  const lonHalf = Math.min(45, 20 / Math.cos((c.lat * Math.PI) / 180));
  return { s: Math.max(-80, c.lat - 15), n: Math.min(80, c.lat + 15), w: c.lon - lonHalf, e: c.lon + lonHalf };
}

/** The area a source's grid spans. */
export const extent = (s: FxSource): Box => ({ n: s.lats[0], s: s.lats[s.rows - 1], w: s.lons[0], e: s.lons[s.cols - 1] });

/**
 * The best data for a place: its city's own detailed region, a listed city's nearby, the world's tiles, and only if
 * those are missing or stale (more than 30 h old) the live fallback. Null if none loads.
 */
export async function sourceFor(place: City): Promise<FxSource | null> {
  const m = await listing<Manifest>('manifest');
  // near enough to a listed city that its region still reaches well past the place on every side
  const near = m && Object.entries(m.cities).find(([, b]) => Math.min(b.n - place.lat, place.lat - b.s) >= 11 && Math.min(b.e - place.lon, place.lon - b.w) >= 16);
  if (m && m.cities[place.id]) return new CitySource(m, place.id);
  if (m && near) return new CitySource(m, near[0]);
  const w = await listing<World>('world');
  if (w && WorldSource.covers(w, regionFor(place))) return new WorldSource(w, regionFor(place));
  const live = new LiveSource(regionFor(place));
  return (await live.init()) ? live : null;
}
