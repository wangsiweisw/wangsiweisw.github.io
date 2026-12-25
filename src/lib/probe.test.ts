// TEMPORARY: real mountain cards, and the wet-bulb rule against models' own snow on flat land; removed before merging
import { gzipSync } from 'node:zlib';
import { describe, it } from 'vitest';
import { getJSON } from './open-meteo';
import { addDays, loadCard, localToday } from './forecast-card/fetch';
import { renderCard } from './forecast-card/render';
import { humidity, snowShare, snowTotals, wetBulb } from './forecast-card/snowline';
const meas = (t: string, s: number, w = 400) => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? s : /[ilI.,:'’|]/.test(c) ? s * 0.28 : /[mwMW%]/.test(c) ? s * 0.86 : s * (w >= 600 ? 0.58 : 0.545)), 0);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
describe.runIf(process.env.GITHUB_EVENT_NAME === 'pull_request')('probe', () => {
  it('draws', async () => {
    const t = localToday();
    for (const [key, place, a, b, lang, units] of [
      ['yose', { name: 'Yosemite Valley', lat: 37.741, lon: -119.578, detail: 'California, United States' }, 1, 3, 'zh', 'C'],
      ['truckee', { name: 'Truckee', lat: 39.328, lon: -120.183, detail: 'California, United States' }, 2, 6, 'en', 'F'],
      ['stamford', { name: 'Stamford', lat: 41.053, lon: -73.539, detail: 'Connecticut, United States' }, 2, 2, 'en', 'F'],
    ] as const) {
      const d = await loadCard(place as any, addDays(t, a), addDays(t, b), () => {}).catch((e) => (console.log('PROBE', key, 'failed', String(e)), null));
      if (!d) continue;
      console.log(`PROBE ${key} ${JSON.stringify({ terrain: d.terrain, clim: d.climStatus, scores: d.scoresStatus, normalSnow: d.clim?.[d.from]?.pSnow, models: d.models.map((m) => [m.name, m.range?.snowTotal.map(Math.round), m.wet && d.terrain && [1000, 1500, 2000, 2500, 3000].map((z) => Math.round(snowTotals(m.wet!, d.terrain!.here, z)[1])), m.snowLine]) })}`);
      const s = gzipSync(renderCard(d, lang, units, meas as any, { display: 'Georgia', body: 'Inter' }).svg).toString('base64');
      for (let i = 0; i * 3000 < s.length; i++) console.log(`SVG ${key} ${String(i).padStart(3, '0')} ${s.slice(i * 3000, (i + 1) * 3000)}`);
    }
  }, 300_000);
  it('compares the rule with own snowfall on flat land', async () => {
    for (const [name, lat, lon] of [['Minneapolis', 44.98, -93.27], ['Chicago', 41.88, -87.63], ['Montreal', 45.5, -73.57], ['Warsaw', 52.23, 21.01], ['Moscow', 55.75, 37.62], ['Harbin', 45.8, 126.53]] as const)
      for (const m of ['ecmwf_aifs025', 'ecmwf_ifs025', 'gfs025']) {
        const j = await getJSON(`https://ensemble-api.open-meteo.com/v1/ensemble?latitude=${lat}&longitude=${lon}&models=${m}&hourly=temperature_2m,dew_point_2m,precipitation,snowfall&forecast_days=10`);
        if (!j?.hourly) { console.log(`RULE ${name} ${m}: no answer`); continue; }
        const h = j.hourly; let [p, own, rule, bias] = [0, 0, 0, 0]; let n = 0;
        for (const k of Object.keys(h).filter((k) => k.startsWith('precipitation'))) {
          const s = k.slice('precipitation'.length); n++;
          h.time.forEach((_: string, i: number) => {
            const [P, T, D, S] = [h[k][i], h[`temperature_2m${s}`][i], h[`dew_point_2m${s}`][i], h[`snowfall${s}`][i]];
            if (!num(P) || !P || !num(T) || !num(D)) return;
            const r = P * snowShare(wetBulb(T, humidity(T, D))); const o = Math.min(P, (S ?? 0) / 0.7);
            p += P; own += o; rule += r; bias += Math.abs(r - o);
          });
        }
        console.log(`RULE ${name} ${m} elev ${j.elevation}: per member precip ${(p / n).toFixed(1)} mm, own snow ${(own / n).toFixed(1)}, rule ${(rule / n).toFixed(1)}, hours' mismatch ${((100 * bias) / p).toFixed(0)}% of precip`);
      }
  }, 300_000);
});
