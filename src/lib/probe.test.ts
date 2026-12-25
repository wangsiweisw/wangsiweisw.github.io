// TEMPORARY: draws real cards in CI so they can be looked at; removed before merging
import { gzipSync } from 'node:zlib';
import { describe, it } from 'vitest';
import { loadSky } from './forecast-card/sky';
import { renderSky } from './forecast-card/sky-card';
const meas = (t: string, s: number, w = 400) => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? s : /[ilI.,:'’|]/.test(c) ? s * 0.28 : /[mwMW%]/.test(c) ? s * 0.86 : s * (w >= 600 ? 0.58 : 0.545)), 0);
describe.runIf(process.env.GITHUB_EVENT_NAME === 'pull_request')('probe', () => {
  it('draws', async () => {
    for (const [key, place, date, lang, units] of [
      ['yose', { name: 'Yosemite Valley', lat: 37.741, lon: -119.578, detail: 'California, United States' }, '2027-01-03', 'zh', 'C'],
      ['nyc', { name: 'New York', lat: 40.71, lon: -74.01 }, '2026-12-25', 'en', 'F'],
      ['tromso', { name: 'Tromsø', lat: 69.65, lon: 18.96, detail: 'Norway' }, '2026-12-26', 'zh', 'C'],
    ] as const) {
      const d = await loadSky(place as any, date, () => {}).catch((e) => (console.log('PROBE', key, 'failed', String(e)), null));
      if (!d) continue;
      console.log(`PROBE ${key} ${JSON.stringify({ tz: d.tz, offset: d.offset, today: d.today, best: d.best, normal: d.normal, runs: d.runs?.map((r) => r.name), models: d.models.map((m) => [m.name, m.n, m.byNight]) })}`);
      const b = gzipSync(renderSky(d, lang, units, meas as any, { display: 'Georgia', body: 'Inter' }).svg).toString('base64');
      for (let i = 0; i * 3000 < b.length; i++) console.log(`SVG ${key} ${String(i).padStart(3, '0')} ${b.slice(i * 3000, (i + 1) * 3000)}`);
    }
  }, 300_000);
});
