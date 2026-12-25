// TEMPORARY: real look-back cards, drawn in CI; removed before merging
import { gzipSync } from 'node:zlib';
import { describe, it } from 'vitest';
import { loadBack, total } from './forecast-card/back';
import { renderBack } from './forecast-card/back-card';
import { addDays, localToday } from './forecast-card/fetch';
const meas = (t: string, s: number, w = 400) => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? s : /[ilI.,:'’|]/.test(c) ? s * 0.28 : /[mwMW%]/.test(c) ? s * 0.86 : s * (w >= 600 ? 0.58 : 0.545)), 0);
describe.runIf(process.env.GITHUB_EVENT_NAME === 'pull_request')('probe', () => {
  it('draws', async () => {
    const t = localToday();
    for (const [key, place, a, b, lang, units] of [
      ['yose', { name: 'Yosemite Valley', lat: 37.741, lon: -119.578, detail: 'California, United States' }, addDays(t, -5), addDays(t, -2), 'zh', 'C'],
      ['nyc', { name: 'New York', lat: 40.71, lon: -74.01 }, '2026-01-24', '2026-01-26', 'en', 'F'],
      ['tahoe', { name: 'Truckee', lat: 39.328, lon: -120.183, detail: 'California, United States' }, '2026-02-10', '2026-02-20', 'zh', 'C'],
      ['old', { name: 'Seattle', lat: 47.6, lon: -122.33 }, '2024-11-18', '2024-11-22', 'en', 'F'],
    ] as const) {
      const d = await loadBack(place as any, a, b, () => {}).catch((e) => (console.log('PROBE', key, 'failed', String(e)), null));
      if (!d) continue;
      console.log(`PROBE ${key} ${JSON.stringify({ from: d.from, to: d.to, provisional: d.provisional, p: total(d.actual, 'p'), sn: total(d.actual, 'sn'), models: d.models.map((m) => [m.name, [7, 5, 3, 2, 1].map((n) => [total(m.byLead[n], 'p')?.toFixed(1), total(m.byLead[n], 'sn')?.toFixed(1)])]) })}`);
      const s = gzipSync(renderBack(d, lang, units, meas as any, { display: 'Georgia', body: 'Inter' }).svg).toString('base64');
      for (let i = 0; i * 3000 < s.length; i++) console.log(`SVG ${key} ${String(i).padStart(3, '0')} ${s.slice(i * 3000, (i + 1) * 3000)}`);
    }
  }, 300_000);
});
