// TEMPORARY: real race-day cards, drawn in CI; removed before merging
import { gzipSync } from 'node:zlib';
import { describe, it } from 'vitest';
import { addDays, localToday } from './forecast-card/fetch';
import { loadRace } from './forecast-card/race';
import { renderRace } from './forecast-card/race-card';
const meas = (t: string, s: number, w = 400) => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? s : /[ilI.,:'’|]/.test(c) ? s * 0.28 : /[mwMW%]/.test(c) ? s * 0.86 : s * (w >= 600 ? 0.58 : 0.545)), 0);
describe.runIf(process.env.GITHUB_EVENT_NAME === 'pull_request')('probe', () => {
  it('draws', async () => {
    const t = localToday();
    for (const [key, place, date, race, lang, units] of [
      ['nyc', { name: 'New York', lat: 40.78, lon: -73.97 }, addDays(t, 6), { start: '08:00', dist: 'half', goal: 5784 }, 'zh', 'C'],
      ['nychalf', { name: 'New York', lat: 40.78, lon: -73.97 }, '2027-03-21', { start: '07:30', dist: 'half', goal: 6300 }, 'en', 'F'],
      ['chicago', { name: 'Chicago', lat: 41.88, lon: -87.63 }, '2027-10-10', { start: '07:30', dist: 'full', goal: 13500 }, 'zh', 'C'],
      ['sing', { name: 'Singapore', lat: 1.29, lon: 103.85 }, addDays(t, 3), { start: '05:00', dist: '10k', goal: 2700 }, 'en', 'F'],
    ] as const) {
      const d = await loadRace(place as any, date, race, () => {}).catch((e) => (console.log('PROBE', key, 'failed', String(e)), null));
      if (!d) continue;
      console.log(`PROBE ${key} ${JSON.stringify({ date: d.date, tz: d.tz, from: new Date(d.from).toISOString(), missing: d.missing, models: d.models.map((m) => [m.name, m.side.n, m.side.t.p50, m.side.td.p50, m.side.score.p50, m.side.rain, m.side.wind.p50]), past: d.past && [d.past.n, d.past.t0, d.past.score, d.past.rain, d.past.years.length] })}`);
      const s = gzipSync(renderRace(d, lang, units, meas as any, { display: 'Georgia', body: 'Inter' }).svg).toString('base64');
      for (let i = 0; i * 3000 < s.length; i++) console.log(`SVG ${key} ${String(i).padStart(3, '0')} ${s.slice(i * 3000, (i + 1) * 3000)}`);
    }
  }, 300_000);
});
