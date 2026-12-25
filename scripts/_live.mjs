// TEMPORARY, never merged: the weather card on the live site (old code) and on this build (new code), a new browser each time
import { chromium } from 'playwright';
const SITES = { live: 'https://siweiwang.me', new: 'http://localhost:4321' };
const places = [
  'lat=37.741&lon=-119.578&name=Yosemite+Valley&from=2026-12-26&to=2026-12-28',
  'lat=41.05&lon=-73.54&name=Stamford&from=2026-12-27&to=2026-12-31',
  'lat=39.327&lon=-120.183&name=Truckee&from=2026-12-28&to=2027-01-02',
];
for (const [i, q] of places.entries())
  for (const s of i % 2 ? ['new', 'live'] : ['live', 'new']) {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/New_York' })).newPage();
    const t0 = Date.now();
    const bad = {};
    let asked = 0;
    p.on('request', (r) => {
      if (/open-meteo/.test(r.url())) asked++;
    });
    p.on('response', async (r) => {
      if (r.status() < 400 || !/open-meteo/.test(r.url())) return;
      const why = ((await r.text().catch(() => '')).match(/reason":"([^"]{0,60})/) ?? [])[1] ?? r.status();
      bad[why] = (bad[why] ?? 0) + 1;
    });
    let first = null;
    let done = null;
    try {
      await p.goto(`${SITES[s]}/forecast/?${q}&lang=zh#card`, { waitUntil: 'load', timeout: 60000 });
      await p.waitForFunction(() => document.querySelector('[data-card] svg'), null, { timeout: 60000 });
      first = Date.now() - t0;
      await p.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 60000 });
      done = Date.now() - t0;
    } catch {}
    console.log(`TIME ${s} place ${i} first ${first} done ${done} asked ${asked} refused ${JSON.stringify(bad)}`);
    await b.close();
    await new Promise((r) => setTimeout(r, 12000));
  }
