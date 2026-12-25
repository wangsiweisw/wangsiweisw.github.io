// TEMPORARY: what each Open-Meteo model really offers. Removed before merging.
import { describe, it } from 'vitest';
import { getJSON } from './open-meteo';

const live = process.env.GITHUB_EVENT_NAME === 'pull_request' || !!process.env.LIVE;
const ENS = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : 'n/a');
const raw = async (url: string) => {
  const j = await getJSON(url);
  if (j) return j;
  const r = await fetch(url).catch(() => null);
  return { error: r ? `${r.status} ${(await r.text()).slice(0, 160)}` : 'network' };
};
const cols = (h: any, v: string) => Object.keys(h).filter((k) => k === v || k.startsWith(`${v}_member`));
const show = (h: any, v: string) => {
  const ks = cols(h, v);
  const all = ks.flatMap((k) => h[k] as unknown[]);
  const ok = all.filter(num);
  return ks.length ? `${v}: ${ks.length} col, ${Math.round((100 * ok.length) / Math.max(1, all.length))}% filled, ${f1(Math.min(...ok))}..${f1(Math.max(...ok))}` : `${v}: absent`;
};
/** Stull (2011) wet bulb, °C */
const wetBulb = (t: number, rh: number) =>
  t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) + 0.00391838 * rh ** 1.5 * Math.atan(0.023101 * rh) - 4.686035;
const rhOf = (t: number, td: number) => 100 * Math.exp((17.625 * td) / (243.04 + td) - (17.625 * t) / (243.04 + t));
const snowShare = (tw: number) => 1 / (1 + 6.99e-5 * Math.exp(2 * (tw + 3.97)));

describe.runIf(live)('probe', () => {
  it(
    'ensemble variables',
    async () => {
      const vars = ['temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'precipitation', 'snowfall', 'rain', 'cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_speed_10m'];
      for (const m of ['ecmwf_aifs025', 'ecmwf_ifs025', 'gfs025']) {
        const j = await raw(`${ENS}?latitude=37.741&longitude=-119.578&timezone=auto&models=${m}&hourly=${vars.join(',')}&forecast_days=3`);
        console.log(`ENS ${m}: ${j.error ?? `elevation ${j.elevation}; ${vars.map((v) => show(j.hourly, v)).join(' | ')}`}`);
      }
      for (const v of ['freezing_level_height', 'temperature_850hPa', 'geopotential_height_850hPa']) {
        for (const m of ['ecmwf_aifs025', 'ecmwf_ifs025', 'gfs025']) {
          const j = await raw(`${ENS}?latitude=37.741&longitude=-119.578&models=${m}&hourly=${v}&forecast_days=2`);
          console.log(`ENS ${m} ${v}: ${j.error ?? show(j.hourly, v)}`);
        }
      }
      const hi = await raw(`${ENS}?latitude=37.741&longitude=-119.578&timezone=auto&models=gfs025&hourly=temperature_2m,dew_point_2m,relative_humidity_2m,snowfall&forecast_days=3&elevation=2200`);
      console.log(`ENS gfs025 elevation=2200: ${hi.error ?? `elevation ${hi.elevation}; ${['temperature_2m', 'dew_point_2m', 'relative_humidity_2m', 'snowfall'].map((v) => show(hi.hourly, v)).join(' | ')}`}`);
    },
    300_000,
  );
  it(
    'is the snow in each model plausible?',
    async () => {
      for (const [name, lat, lon] of [['Yosemite Valley', 37.741, -119.578], ['Fairbanks', 64.84, -147.72], ['Buffalo', 42.89, -78.88]] as const) {
        for (const m of ['ecmwf_aifs025', 'ecmwf_ifs025', 'gfs025']) {
          const j = await raw(`${ENS}?latitude=${lat}&longitude=${lon}&timezone=auto&models=${m}&hourly=temperature_2m,dew_point_2m,precipitation,snowfall&forecast_days=10`);
          if (j.error) {
            console.log(`SNOW ${name} ${m}: ${j.error}`);
            continue;
          }
          const h = j.hourly;
          const suf = cols(h, 'temperature_2m').map((k) => k.slice('temperature_2m'.length));
          let p = 0, own = 0, rule = 0, tw = 0, wsum = 0, over = 0;
          for (const s of suf)
            h.time.forEach((_: string, i: number) => {
              const [P, S, T, D] = [h[`precipitation${s}`]?.[i], h[`snowfall${s}`]?.[i], h[`temperature_2m${s}`]?.[i], h[`dew_point_2m${s}`]?.[i]];
              if (!num(P) || !num(T)) return;
              const w = num(D) ? wetBulb(T, Math.min(99, rhOf(T, D))) : T;
              p += P;
              own += num(S) ? S / 0.7 : 0;
              if (num(S) && S / 0.7 > P + 0.11) over++;
              rule += P * snowShare(w);
              tw += P * w;
              wsum += P;
            });
          const n = suf.length;
          console.log(`SNOW ${name} ${m} (elev ${j.elevation}): 10-day mean precip ${f1(p / n)} mm, model's own snow ${f1(own / n)} mm water, wet-bulb rule ${f1(rule / n)} mm water, wet bulb while wet ${f1(tw / wsum)} C, hours with snow > precip ${over}`);
        }
      }
    },
    300_000,
  );
  it(
    'single runs, past runs and the archive',
    async () => {
      const ms = ['ecmwf_aifs025_single', 'ecmwf_ifs025', 'ecmwf_ifs', 'gfs_seamless', 'icon_seamless'];
      const vars = ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'temperature_2m', 'dew_point_2m', 'wind_speed_10m', 'wind_speed_250hPa', 'total_column_integrated_water_vapour'];
      const j = await raw(`https://api.open-meteo.com/v1/forecast?latitude=41.66&longitude=-77.82&timezone=auto&models=${ms.join(',')}&hourly=${vars.join(',')}&forecast_days=3`);
      if (j.error) console.log(`RUN: ${j.error}`);
      else for (const m of ms) console.log(`RUN ${m}: ${vars.map((v) => { const a = (j.hourly[`${v}_${m}`] ?? []) as unknown[]; const ok = a.filter(num); return `${v} ${ok.length}/${a.length} ${f1(Math.min(...ok))}..${f1(Math.max(...ok))}`; }).join(' | ')}`);
      const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      for (const m of ['ecmwf_aifs025_single', 'ecmwf_ifs025', 'gfs_seamless']) {
        const v = ['precipitation_previous_day3', 'snowfall_previous_day3', 'temperature_2m_previous_day3', 'precipitation_previous_day7', 'cloud_cover_previous_day3', 'dew_point_2m_previous_day3'];
        const p = await raw(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=42.89&longitude=-78.88&timezone=auto&models=${m}&hourly=${v.join(',')}&start_date=${day(-14)}&end_date=${day(-7)}`);
        console.log(`PAST ${m}: ${p.error ?? v.map((x) => show(p.hourly, x)).join(' | ')}`);
      }
      for (const m of ['era5', 'era5_land', 'ecmwf_ifs', 'best_match']) {
        const a = await raw(`https://archive-api.open-meteo.com/v1/archive?latitude=42.89&longitude=-78.88&timezone=auto&models=${m}&daily=precipitation_sum,snowfall_sum,temperature_2m_max&start_date=${day(-12)}&end_date=${day(0)}`);
        console.log(`ARCHIVE ${m}: ${a.error ?? a.daily.time.map((t: string, i: number) => `${t.slice(5)} ${a.daily.precipitation_sum[i] ?? '-'}mm/${a.daily.snowfall_sum[i] ?? '-'}cm`).join(', ')}`);
      }
      const c = await raw(`https://archive-api.open-meteo.com/v1/archive?latitude=41.66&longitude=-77.82&timezone=auto&models=era5&hourly=cloud_cover&start_date=2024-12-28&end_date=2025-01-11`);
      console.log(`ARCHIVE cloud: ${c.error ?? show(c.hourly, 'cloud_cover')}`);
    },
    300_000,
  );
});
